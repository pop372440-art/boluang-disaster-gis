# Executive data

- Burn detections from NASA LP DAAC MCD64A1 V061, DOI 10.5067/MODIS/MCD64A1.061, retrieved via ORNL DAAC REST on 2026-12-15. January 2024 through September 2026. Query every six months, using the first day of the start and end months in AYYYYDDD format.
  https://modis.ornl.gov/rst/api/v1/MCD64A1/subset?latitude=18.13&longitude=98.38&band=Burn_Date&startDate=A2024001&endDate=A2024153&kmAboveBelow=20&kmLeftRight=20
- Keep pairs [row-major index, positive Burn_Date]. partial records missing retrievals within the 81 x 81 subset. Origin and cell dimensions in analysis.ts. Count each cell once per selected interval, using its centre for administrative assignment. Coarse pixels and incomplete retrievals limit accuracy. These are never municipal damage or incident records.
- parks.json from © OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright . Relations 5963447 and 21372234 clipped to [98.17,17.91,98.57,18.38], simplified to 0.00035 degrees on 2026-12-15. Derived boundary data is available under ODbL 1.0. Not cadastral boundaries.
- settlements.json uses existing municipal public reference points that match village polygons. Other villages use distance to the polygon.
- NASA FIRMS NOAA-20 VIIRS archive for selected historical months. Current-day feed uses existing environmental summary. Dates use Bangkok local time. The two feeds have different coverage. No writes or LINE delivery.

## Forest snapshot 2026-12-15
- Municipal boluang.json (tambon) and block.json (villages) from public/geojson. Resolve only unique village membership. Row 14 holds gaps and ambiguous areas.
- National reserved forests via DMR, fields OBJECTID,FR_NAME,PROVINCE,NRF_CODE,AREA_RAI,OFFICE
  https://gisportal.dmr.go.th/arcgis/rest/services/Data_Production/DB3_NATIONAL_FOREST/MapServer/0/query?geometry=98.26,17.96,98.50,18.30&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&returnGeometry=true&outSR=4326&geometryPrecision=7&f=geojson&outFields=OBJECTID,FR_NAME,PROVINCE,NRF_CODE,AREA_RAI,OFFICE
- National parks via Fisheries GIS, 2568 layer 21. Use NPRK only.
  https://gisportal.fisheries.go.th/arcgis/rest/services/Hosted/%E0%B8%9E%E0%B8%B7%E0%B9%89%E0%B8%99%E0%B8%97%E0%B8%B5%E0%B9%88%E0%B8%9B%E0%B9%88%E0%B8%B2%E0%B8%AD%E0%B8%99%E0%B8%B8%E0%B8%A3%E0%B8%B1%E0%B8%81%E0%B8%A9%E0%B9%8C%E0%B8%95%E0%B8%B2%E0%B8%A1%E0%B8%9B%E0%B8%A3%E0%B8%B0%E0%B8%81%E0%B8%B2%E0%B8%A8%E0%B8%A3%E0%B8%B2%E0%B8%8A%E0%B8%81%E0%B8%B4%E0%B8%88%E0%B8%88%E0%B8%B2/FeatureServer/21/query?geometry=98.26,17.96,98.50,18.30&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&returnGeometry=true&outSR=4326&geometryPrecision=7&f=geojson&outFields=*
- Mae Tho relation 21372234 from parks.json remains reference only. Never add to gazetted areas.
- Use scripts/import-executive-forests.sql after migration. Snapshot only. For updates validate sources, dates and extent before replacing rows and refreshing the materialized view in a single owner transaction. Area in rai uses unsimplified geography divided by 1600. Popup hit tests use simplified display geometries, not legal boundary determinations. Never aggregate park and reserve without subtracting their shared footprint.
