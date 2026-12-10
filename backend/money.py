from decimal import Decimal, ROUND_HALF_UP

def money(value):
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))

def totals(items, tax_rate, service_rate=0):
    subtotal = sum((Decimal(str(i["price"])) * i["qty"] for i in items), Decimal("0"))
    tax = (subtotal * Decimal(str(tax_rate)) / 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    service = (subtotal * Decimal(str(service_rate)) / 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {"subtotal": money(subtotal), "tax_amount": float(tax), "service_charge_amount": float(service),
            "total_amount": money(subtotal + tax + service)}
