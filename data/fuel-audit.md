# Milpitas fuel survey

Reviewed 12 December 2026. The game has **18 public gasoline stops** and one additional commercial fleet yard. The public list reflects stations found within the Milpitas city boundary. Business names and services can change.

### Inventory

The starting point was the local © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) extract used for the streets, including standalone fuel nodes in the regional PBF. The city polygon contained five fuel nodes and thirteen fuel ways, one of which is the fleet facility. The separate North McCarthy Chevron has a mapped canopy but was missing from that fuel search. For a second pass, addresses were compared with [Gas Station Atlas](https://gasstationatlas.com/gas-stations/california/milpitas/), [California Gas Price](https://www.californiagasprice.com/city/us/california/milpitas), [GasWiser](https://www.gaswiser.com/city/milpitas-ca), the Santa Clara County [food facility register](https://eservices.sccgov.org/FacilityInspection/), and the local and operator sources below.

| Public address | Fuel brand | Mapped canopy way | Evidence and decisions |
| --- | --- | --- | --- |
| 12 N Park Victoria Dr | Marathon | 304323237 | [December listings](https://www.gaswiser.com/city/milpitas-ca/fuel/regular) agree with [iExit](https://www.iexitapp.com/map/4/california/1876/i-680-north/search/1/gas-stations). Older food records still list Shell. |
| 27 S Park Victoria Dr | 76 | 95777765 | [Local station listings](https://www.californiagasprice.com/city/us/california/milpitas) and B & K Union 76 in county food records. |
| 950 E Calaveras Blvd | Shell | 681659792 | [Shell](https://find.shell.com/us/fuel/10008043-950-e-calaveras-blvd/en_US) identifies a wash. The tunnel follows the westbound portion of one-way drive-through 929859301. |
| 990 Jacklin Rd | Shell | inferred | [Shell](https://find.shell.com/us/fuel/10008044-990-jacklin-road/en_US) and fuel area 878049899. Roof position and dimensions estimated inside the forecourt. |
| 1575 Landess Ave | ARCO | 39041330 | County food records list ARCO ampm #7081. |
| 1490 S Park Victoria Dr | Chevron | 878822400, 878822401 | [ExtraMile](https://www.chevronextramile.com/station-finder/1490-s-park-victoria-dr-milpitas-ca-95035-6952-id92534/). Two pump shelters at different angles. |
| 1249 Great Mall Dr | Chevron | 202371869 | County food records list Chevron #1320 and [McDonald’s](https://www.mcdonalds.com/us/en-us/location/14680.html) at this address. |
| 10 N Main St | City Gas | 1234521143 | [Milpitas building records](https://www.milpitas.gov/Archive/ViewFile/Item/191#page=1) and local listings. |
| 190 W Calaveras Blvd | 76 | 345175227 | [Milpitas Fast Fill Market](https://eservices.sccgov.org/FacilityInspection/Home/ShowDetail/PR0412947) is the county listing. Old map labels include 7-Eleven. |
| 97 S Abbott Ave | Gulf | 345175228 | Recent [Gulf listing](https://www.gaswiser.com/station/milpitas-ca/97-s-abbott-ave) supersedes earlier 76 references. County market name is Abbott Fuel and Food. |
| 43 S Abbott Ave | ARCO | 878827691 | [Local station directory](https://www.iexitapp.com/map/4/california/2069/i-880-north/35699/milpitas-mountain-view-calaveras-boulevard) and Betty’s ARCO in county food records. |
| 1780 S Main St | Shell | 426526486 | [Shell](https://find.shell.com/us/fuel/10008041-1780-s-main-st/en_US) and county Starlite Shell listing. Two staggered wings. |
| 1787 S Main St | Rotten Robbie | 902155025 | [Store 66](https://rottenrobbie.com/locations). Dispensers fit between the mapped north–south drive lanes. |
| 1885 N Milpitas Blvd | Shell | 923571202 | [Shell](https://find.shell.com/us/fuel/13226140-1885-n-milpitas-blvd/en_US) and [city permit records](https://www.milpitas.gov/ArchiveCenter/ViewFile/Item/1528#page=5) support the change from Speedway. |
| 1640 N Milpitas Blvd | 76 | 428834837 | [City records](https://www.milpitas.gov/ArchiveCenter/ViewFile/Item/258#page=3) and [Rocket #5671](https://www.ubereats.com/store/rocket-5671/XBv7-TRzWd-_635sXtyYzQ). The pump canopy was mapped as a solid building. |
| 1551 California Cir | Chevron | 878818782 | [Power Market](https://pwrmarket.com/locations/3086/) identifies its Chevron station and market. |
| 1625 N McCarthy Blvd | Chevron | 1362834055 | [ExtraMile](https://www.chevronextramile.com/station-finder/1625-n-mccarthy-blvd-milpitas-ca-95035-7415-id382392/) and [city permit](https://www.milpitas.gov/Archive/ViewFile/Item/1394#page=2). Matched to shop 1531020674 on the west side of N McCarthy near Dixon Landing. |
| 367 Cypress Dr | Chevron | 878820181 | [iExit](https://www.iexitapp.com/map/4/california/2069/i-880-north/search/1/gas-stations) and county records identify McCarthy Ranch Premier Chevron. The map incorrectly assigns 1625 N McCarthy to this complex. The adjacent unit at 367 Cypress #120 is listed as [Brew & Banh Mi Cafe](https://eservices.sccgov.org/facilityinspection/Home/ShowHistory/PR0369170). |

[Flyers Energy at 800 Ames Ave](https://www.flyersenergy.com/locations/california/milpitas-800-ames-ave) advertises commercial cardlock fueling. Its open-air islands are scenery, outside the public fuel list. Duplicate ARCO/BP listings at the same addresses were counted once. The inventory excludes repair and smog-only listings, including [635 Trade Zone Blvd](https://www.speedeeoil.com/locations/ca/milpitas/635-trade-zone-blvd/) and [1456 S Main St](https://scvurppp.org/wp-content/uploads/2020/rowd/ar/14-15/Milpitas_2014-15_MRP_AR.pdf#page=70), and [EV charging at 301 Ranch Dr](https://www.allgasstations.com/CA/Milpitas/122625/).

### Geometry and limits

The canopy axes, shop fronts, lane positions and pavement outlines in [stations.ts](../src/stations.ts) use the local street projection in metres. The source footprints and driveways are © OpenStreetMap contributors, licensed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Roof estimates and driveway edges were compared with USDA NAIP 2022 imagery via the California Department of Fish and Wildlife, as recorded in the [imagery manifest](roof-colors-manifest.json). No aerial imagery or commercial sign artwork is shipped with these models.

The pavement outlines approximate drivable areas. Each listed stop lies between pump islands. Island counts, heights, decorative shop signs, LED numbers and other architectural details are illustrative. The prices are fictional and the wash is scenery. The small extra footprint 304323238 at Park Victoria remains omitted because its location conflicts with clear forecourt access. Ledger and permit names can differ from current signage, particularly at independently operated convenience stores. The audit covers publicly identifiable gasoline stations, with no claim of coverage for private industrial pumps or EV-only locations.
