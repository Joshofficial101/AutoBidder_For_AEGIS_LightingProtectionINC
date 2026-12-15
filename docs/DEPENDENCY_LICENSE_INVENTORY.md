# BidMotive Dependency and License Inventory

Inventory date: August 15, 2026

This engineering inventory documents the principal production dependencies used by the PDF-to-plan path. Verify package manifests and bundled binary notices again before every public release. This is not legal advice.

| Component | Observed version | Declared license | Use in BidMotive |
| --- | ---: | --- | --- |
| pdfplumber | 0.11.10 | MIT | PDF text and vector object extraction |
| pdfminer.six | Transitive | MIT | PDF parsing through pdfplumber |
| pdf2image | 1.17.0 | MIT | Poppler rendering integration |
| Poppler | Removed | Review before reinstalling | Deferred PDF rasterization executable |
| pytesseract | 0.3.13 | Apache-2.0 | Tesseract Python integration |
| Tesseract OCR | 5.5.3 | Apache-2.0 | Sheet-title and plan-label OCR |
| OpenCV Python | 5.0.0.93 | Apache-2.0 | Deskewing, thresholding, Hough lines, and contours |
| NumPy | 2.5.1 | BSD-3-Clause and bundled third-party notices | Image/geometry arrays |
| Pillow | 12.3.0 | MIT-CMU | Image conversion and underlay encoding |
| Shapely | 2.1.2 | BSD-3-Clause | Polygon validation and scoring |
| FastAPI | 0.121.3 | MIT | API framework |
| Pydantic | 2.13.4 | MIT | Request and response validation |
| Uvicorn | 0.30.6 | BSD-3-Clause | ASGI server |
| React / React DOM | 18.3.x | MIT | Browser UI |
| Konva / React Konva | 10.3.x / 18.2.x | MIT | Editable plan canvas |
| SheetJS `xlsx` | 0.18.5 | Apache-2.0 | Browser workbook export/report tooling |

The scanner is archived. Poppler, pdfplumber and pdfminer.six are no longer installed in the project. PDF quote exports use ReportLab.

Before release:

1. Generate locked Python and Node dependency reports.
2. Review transitive licenses and Poppler notices before reinstalling or distributing the scanner.
3. Confirm that every distributed binary includes required notices/source offers.
4. Run vulnerability and software-composition scans.
5. Record reviewed versions and approvals in the release checklist.
