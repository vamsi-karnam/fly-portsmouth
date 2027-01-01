"""Number codes of the city data. Keep these the same as src/core/city.ts."""

GROUND = dict(
    sea=0, urban=1, grass=2, pitch=3, garden=4, shingle=5, sand=6, mud=7, lake=8, asphalt=9, paved=10,
    yard=11, wood=12, cemetery=13, allotment=14, rail=15, playground=16, dock=17, saltmarsh=18, promenade=19,
    pier=20, pontoon=21, field=22,
)
ROAD = dict(
    motorway=0, trunk=1, primary=2, secondary=3, tertiary=4, residential=5, service=6, livingStreet=7,
    pedestrian=8, footway=9, cycleway=10, path=11, steps=12, track=13, rail=14,
)
ROAD_FLAG = dict(
    oneway=1, bridge=2, tunnel=4, roundabout=8, lit=16, pavementLeft=32, pavementRight=64, cycleLane=128,
    busOnly=256, noMotor=512, seafront=1024,
)
CONTROL = dict(signal=1, crossingSignal=2, zebra=3, giveWay=4, stop=5)
BUILDING = dict(
    generic=0, terrace=1, semi=2, detached=3, flats=4, tower=5, shop=6, office=7, industrial=8, warehouse=9,
    school=10, church=11, garage=12, hospital=13, civic=14, hotel=15, pub=16, university=17, station=18,
    military=19, shed=20, canopy=21, carPark=22, stadium=23, pier=24, fort=25, outline=26,
)
ROOF = dict(flat=0, gabled=1, hipped=2, pyramid=3, lean=4, dome=5, mansard=6)
BUILDING_FLAG = dict(landmark=1, shopfront=2, outline=4, bay=8, wing=16, leanFlip=32, estimated=64)
PLACE = dict(
    busStop=1, busShelter=2, bench=3, bin=4, postBox=5, phoneBox=6, streetLamp=7, signalPost=8,
    fastFood=10, cafe=11, restaurant=12, pub=13, iceCream=14, shop=15,
    statue=20, memorial=21, artwork=22, fountain=23, flagpole=24, viewpoint=25, attraction=26, museum=27,
    bikeBay=30, scooterBay=31, taxi=32, station=33, ferryTerminal=34, toilets=35, lifebuoy=36,
    buoy=40, playground=41, fishing=42, bollard=43, bandstand=44, beachHut=45,
)
