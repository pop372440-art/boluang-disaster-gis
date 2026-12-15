# Executive data

- Burn detections from NASA LP DAAC MCD64A1 V061, DOI 10.5067/MODIS/MCD64A1.061, retrieved via ORNL DAAC REST on 2026-12-15. January 2024 through September 2026. Query every six months, using the first day of the start and end months in AYYYYDDD format.
  https://modis.ornl.gov/rst/api/v1/MCD64A1/subset?latitude=18.13&longitude=98.38&band=Burn_Date&startDate=A2024001&endDate=A2024153&kmAboveBelow=20&kmLeftRight=20
- Keep pairs [row-major index, positive Burn_Date]. partial records missing retrievals within the 81 x 81 subset. Origin and cell dimensions in analysis.ts. Count each cell once per selected interval, using its centre for administrative assignment. Coarse pixels and incomplete retrievals limit accuracy. These are never municipal damage or incident records.
- parks.json from © OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright . Relations 5963447 and 21372234 clipped to [98.17,17.91,98.57,18.38], simplified to 0.00035 degrees on 2026-12-15. Derived boundary data is available under ODbL 1.0. Not cadastral boundaries.
- settlements.json uses existing municipal public reference points that match village polygons. Other villages use distance to the polygon. Local forest reserve GeoJSON is held only in the browser.
- NASA FIRMS NOAA-20 VIIRS archive for selected historical months. Current-day feed uses existing environmental summary. Dates use Bangkok local time. The two feeds have different coverage. No writes or LINE delivery.
