# Adaptive vendor pricing import

BidMotive accepts `.xlsx`, `.xlsm`, `.xls`, `.csv`, and `.tsv` pricing catalogs. A vendor does not need to use the ERICO template or exact column wording.

The importer analyzes up to the first 60 rows of every sheet, detects one- or two-row headers, and maps business meanings such as:

- part/SKU/item code and material description
- material, product category, manufacturer, and unit of measure
- list/retail, sell/customer, net/dealer, cost/purchase, and extended/total prices
- quantity, package quantity, labor rate, and currency

All recognized price types are retained on each normalized catalog item. The selected **Price Used for Bid** mode determines the effective price:

- `auto` or `sell`: sell/customer, then list, net, cost, and total
- `list`: list, then sell, net, cost, and total
- `net`: net, then cost, sell, list, and total
- `cost`: cost, then net, sell, list, and total

Prices expressed per hundred or thousand are normalized to each. Case/pack prices are divided by the package quantity when the pricing unit identifies a case or pack. If only an extended total and quantity exist, the importer derives the unit price.

The bid preview shows the sheets used, mapped columns, item count, coverage by price type, effective policy, warnings, and mapping confidence. The importer deliberately does not guess a price from an arbitrary numeric column, preventing UPCs, weights, dates, or pack counts from becoming prices.

Advanced API clients can supply `pricing_column_overrides`, mapping a semantic field (for example `cost_price`) to an exact source header. Automatic analysis remains the default.

Run the regression check with:

```powershell
python tests/verify_adaptive_pricing_import.py
```
