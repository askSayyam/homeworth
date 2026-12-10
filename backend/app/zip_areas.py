"""Human-readable area names for the King County zipcodes in the dataset."""

ZIP_AREAS: dict[str, str] = {
    "98001": "Auburn", "98002": "Auburn", "98003": "Federal Way", "98004": "Bellevue",
    "98005": "Bellevue", "98006": "Bellevue", "98007": "Bellevue", "98008": "Bellevue",
    "98010": "Black Diamond", "98011": "Bothell", "98014": "Carnation", "98019": "Duvall",
    "98022": "Enumclaw", "98023": "Federal Way", "98024": "Fall City", "98027": "Issaquah",
    "98028": "Kenmore", "98029": "Issaquah", "98030": "Kent", "98031": "Kent", "98032": "Kent",
    "98033": "Kirkland", "98034": "Kirkland", "98038": "Maple Valley", "98039": "Medina",
    "98040": "Mercer Island", "98042": "Kent", "98045": "North Bend", "98052": "Redmond",
    "98053": "Redmond", "98055": "Renton", "98056": "Renton", "98058": "Renton", "98059": "Renton",
    "98065": "Snoqualmie", "98070": "Vashon", "98072": "Woodinville", "98074": "Sammamish",
    "98075": "Sammamish", "98077": "Woodinville", "98092": "Auburn", "98102": "Seattle · Eastlake",
    "98103": "Seattle · Fremont", "98105": "Seattle · University District", "98106": "Seattle · Delridge",
    "98107": "Seattle · Ballard", "98108": "Seattle · Georgetown", "98109": "Seattle · Queen Anne",
    "98112": "Seattle · Capitol Hill", "98115": "Seattle · Wedgwood", "98116": "Seattle · West Seattle",
    "98117": "Seattle · Crown Hill", "98118": "Seattle · Columbia City", "98119": "Seattle · Queen Anne",
    "98122": "Seattle · Central District", "98125": "Seattle · Lake City", "98126": "Seattle · West Seattle",
    "98133": "Seattle · Bitter Lake", "98136": "Seattle · Fauntleroy", "98144": "Seattle · Mount Baker",
    "98146": "Burien", "98148": "Burien", "98155": "Shoreline", "98166": "Burien", "98168": "Tukwila",
    "98177": "Shoreline", "98178": "Seattle · Rainier Beach", "98188": "SeaTac", "98198": "Des Moines",
    "98199": "Seattle · Magnolia",
}


def area_for(zipcode: str) -> str | None:
    return ZIP_AREAS.get(zipcode)
