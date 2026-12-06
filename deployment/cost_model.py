"""Transparent cloud cost model for MAMA-AI (USD / month).

Every unit price is listed in PRICES with its source and the date it was checked. Prices marked
verified=False are planning placeholders that MUST be confirmed in the provider's calculator for the
chosen region before budgeting. Regional uplift (e.g. af-south-1 Cape Town, southafricanorth) is a
multiplier because published anchors are US-region list prices.

Usage:  python deployment/cost_model.py            (prints all scenarios as a markdown table)
        python deployment/cost_model.py --json     (machine-readable)
"""
from __future__ import annotations

import argparse
import json
import math
from dataclasses import asdict, dataclass

HOURS = 730  # hours per month used by AWS/Azure calculators

PRICES = {
    # AWS, us-east-1 list prices
    "aws_fargate_vcpu_h": dict(usd=0.04048, src="aws.amazon.com/fargate/pricing ($0.000011244 per vCPU-second, Linux/x86)", checked="2026-12-06", verified=True),
    "aws_fargate_gb_h": dict(usd=0.004446, src="aws.amazon.com/fargate/pricing ($0.000001235 per GB-second)", checked="2026-12-06", verified=True),
    "aws_rds_t4g_small_h": dict(usd=0.032, src="RDS PostgreSQL db.t4g.small Single-AZ on-demand (third-party price tracker, matches AWS list)", checked="2026-12-06", verified=True),
    "aws_rds_t4g_medium_h": dict(usd=0.065, src="planning value: ~2x t4g.small", checked="2026-12-06", verified=False),
    "aws_rds_storage_gb": dict(usd=0.115, src="planning value for gp3/gp2 storage", checked="2026-12-06", verified=False),
    "aws_s3_gb": dict(usd=0.023, src="S3 Standard first 50 TB, us-east-1", checked="2026-12-06", verified=True),
    "aws_s3_glacier_ir_gb": dict(usd=0.004, src="planning value for Glacier Instant Retrieval", checked="2026-12-06", verified=False),
    "aws_alb": dict(usd=22.0, src="planning value: ALB base + low LCU", checked="2026-12-06", verified=False),
    "aws_egress_gb": dict(usd=0.09, src="internet egress first tier (planning value)", checked="2026-12-06", verified=False),
    # Azure
    "az_pg_b1ms_month": dict(usd=12.0, src="Azure PostgreSQL Flexible B1ms, cheapest US region (third-party tracker); ~16 in southafricanorth", checked="2026-12-06", verified=True),
    "az_pg_b2s_month": dict(usd=50.0, src="planning value", checked="2026-12-06", verified=False),
    "az_blob_hot_lrs_gb": dict(usd=0.0184, src="Blob Hot LRS first 50 TB (West US 2, published guide)", checked="2026-12-06", verified=True),
    "az_container_vcpu_h": dict(usd=0.0864, src="planning value: Container Apps dedicated vCPU-hour - CONFIRM", checked="2026-12-06", verified=False),
    "az_container_gb_h": dict(usd=0.0108, src="planning value: Container Apps GiB-hour - CONFIRM", checked="2026-12-06", verified=False),
    "az_appgw": dict(usd=25.0, src="planning value: Front Door/App Gateway basic", checked="2026-12-06", verified=False),
}


@dataclass
class Scenario:
    name: str
    mothers_per_year: int
    visits_per_mother: float = 4.0
    images_per_visit: float = 3.0
    mb_per_image: float = 0.35          # 512x512 8-bit PNG + overlay + thumbnail
    retention_years: float = 5.0        # research retention; hot for 1 year, then archive
    api_tasks: int = 2                  # >=2 for availability
    api_vcpu: float = 0.5
    api_gb: float = 1.0
    db_tier: str = "small"
    region_uplift: float = 1.15         # Cape Town / South Africa North vs US list price (planning assumption)


def storage_gb(s: Scenario) -> tuple[float, float]:
    per_year = s.mothers_per_year * s.visits_per_mother * s.images_per_visit * s.mb_per_image / 1024
    hot = per_year                       # latest 12 months
    cold = per_year * max(s.retention_years - 1, 0)
    return hot, cold


def inferences_per_second_peak(s: Scenario) -> float:
    per_day = s.mothers_per_year * s.visits_per_mother / 365
    return per_day / (8 * 3600) * 5      # clinic hours, 5x burstiness


def aws(s: Scenario) -> dict:
    p = {k: v["usd"] for k, v in PRICES.items()}
    hot, cold = storage_gb(s)
    compute = s.api_tasks * HOURS * (s.api_vcpu * p["aws_fargate_vcpu_h"] + s.api_gb * p["aws_fargate_gb_h"])
    web = 1 * HOURS * (0.25 * p["aws_fargate_vcpu_h"] + 0.5 * p["aws_fargate_gb_h"])
    db_h = p["aws_rds_t4g_small_h"] if s.db_tier == "small" else p["aws_rds_t4g_medium_h"]
    db = HOURS * db_h + 20 * p["aws_rds_storage_gb"]
    store = hot * p["aws_s3_gb"] + cold * p["aws_s3_glacier_ir_gb"]
    egress = (s.mothers_per_year * s.visits_per_mother / 12) * 2 / 1024 * p["aws_egress_gb"]  # ~2 MB dashboard traffic per visit
    items = dict(compute=compute + web, database=db, object_storage=store, load_balancer=p["aws_alb"], egress=egress)
    return {k: round(v * s.region_uplift, 2) for k, v in items.items()}


def azure(s: Scenario) -> dict:
    p = {k: v["usd"] for k, v in PRICES.items()}
    hot, cold = storage_gb(s)
    compute = s.api_tasks * HOURS * (s.api_vcpu * p["az_container_vcpu_h"] + s.api_gb * p["az_container_gb_h"])
    web = HOURS * (0.25 * p["az_container_vcpu_h"] + 0.5 * p["az_container_gb_h"])
    db = p["az_pg_b1ms_month"] if s.db_tier == "small" else p["az_pg_b2s_month"]
    store = hot * p["az_blob_hot_lrs_gb"] + cold * p["az_blob_hot_lrs_gb"] * 0.2
    items = dict(compute=compute + web, database=db + 20 * 0.115, object_storage=store, gateway=p["az_appgw"])
    return {k: round(v * s.region_uplift, 2) for k, v in items.items()}


def on_prem(s: Scenario) -> dict:
    """Amortised hardware at a KEMRI/county data centre. Capital items over 4 years; all planning values."""
    server = 6000 if s.mothers_per_year < 50_000 else 14000      # 1U server (pilot/county) vs 2-node cluster
    nas_tb = max(4, math.ceil(sum(storage_gb(s)) / 1024 * 2.5))  # RAID + backup copy
    nas = 900 + 60 * nas_tb
    ups = 800
    capex_month = (server + nas + ups) / 48
    power = (0.35 if s.mothers_per_year < 50_000 else 0.9) * 24 * 30 * 0.20   # kW * h * USD/kWh (planning)
    connectivity = 80
    sysadmin = 300 if s.mothers_per_year < 50_000 else 1200              # fractional FTE
    return {k: round(v, 2) for k, v in dict(hardware_amortised=capex_month, power=power, connectivity=connectivity, operations=sysadmin).items()}


SCENARIOS = [
    Scenario("Pilot (MAMA-PILOT-01, 2 sub-counties)", mothers_per_year=60, api_tasks=1, api_vcpu=0.5, api_gb=1),
    Scenario("Diagnostic cohort (MAMA-DX-02)", mothers_per_year=600, api_tasks=2),
    Scenario("County roll-out (1 lake-endemic county)", mothers_per_year=40_000, api_tasks=2, api_vcpu=1, api_gb=2),
    Scenario("Regional (8 lake-endemic counties)", mothers_per_year=300_000, api_tasks=4, api_vcpu=1, api_gb=2, db_tier="medium"),
]


def run() -> list[dict]:
    out = []
    for s in SCENARIOS:
        hot, cold = storage_gb(s)
        a, z, o = aws(s), azure(s), on_prem(s)
        out.append(dict(scenario=asdict(s), storage_hot_gb=round(hot, 1), storage_archive_gb=round(cold, 1),
                        peak_inferences_per_s=round(inferences_per_second_peak(s), 4),
                        aws=a, aws_total=round(sum(a.values()), 2), azure=z, azure_total=round(sum(z.values()), 2),
                        on_prem=o, on_prem_total=round(sum(o.values()), 2)))
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()
    res = run()
    if args.json:
        print(json.dumps(dict(prices=PRICES, results=res), indent=1))
    else:
        print("| Scenario | Mothers/yr | Hot GB | Archive GB (5y) | Peak inf/s | AWS $/mo | Azure $/mo | On-prem $/mo |")
        print("|---|---:|---:|---:|---:|---:|---:|---:|")
        for r in res:
            s = r["scenario"]
            print(f"| {s['name']} | {s['mothers_per_year']:,} | {r['storage_hot_gb']:,} | {r['storage_archive_gb']:,} | {r['peak_inferences_per_s']} | "
                  f"{r['aws_total']:,.0f} | {r['azure_total']:,.0f} | {r['on_prem_total']:,.0f} |")
        unverified = [k for k, v in PRICES.items() if not v["verified"]]
        print(f"\nUnverified planning prices ({len(unverified)}): {', '.join(unverified)}")
