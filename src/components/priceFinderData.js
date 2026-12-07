import cities from "../data/india-price-cities.json";

export const normalize = (value) => value.normalize("NFD").replace(/\p{M}/gu, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const cityAliases = {
  1277333: "Bangalore", 1275339: "Bombay", 1275004: "Calcutta",
  1273294: "New Delhi", 1253573: "Baroda", 1265873: "Calicut",
  1263780: "Mangalore", 1255344: "Suryapet",
  1278149: "Chhatrapati Sambhajinagar", 1259425: "Pondicherry",
};

const citiesByLabel = new Map(cities.map(([id, city, state]) => ({
  id: String(id), label: city + ", " + state, search: city + " " + (cityAliases[id] ?? ""),
})).reverse().map((option) => [option.label, option]));
export const cityOptions = [...citiesByLabel.values()].reverse();

const coordinates = new Map(cities.map(([id, , , lat, lon]) => [String(id), [lat, lon]]));

// Match the named depot locality first. Where the circular gives only a
// town or an abbreviated address, use the nearest identified town centre.
const depotLocalities = [
  [/kumaspur|sonipat/, "1255744"], [/tuglaka|tughlaka|south east delhi/, "1254129"],
  [/gudavalli|^vijay/, "1253184"], [/raipur|tehsil district/, "1258980"],
  [/patna/, "1260086"], [/daman/, "1273618"], [/valwada|valvada/, "7279741"],
  [/silvassa/, "1256259"], [/halol|maghasar/, "1270474"],
  [/kazipura|atarsumba|kheda/, "1266809"], [/navsar|vesma/, "1261653"],
  [/rajoda|sanand/, "1257486"], [/rajkot/, "1258847"], [/baroda|vadodara/, "1253573"],
  [/valsad|vapi/, "7279741"], [/baddi/, "7279742"], [/baghola/, "1260637"],
  [/binola/, "1263799"], [/rewari/, "1258178"], [/jammu/, "1269321"],
  [/bangalore|bengaluru/, "1277333"], [/mangalore|mangaluru/, "1263780"],
  [/calicut|kozhikode/, "1265873"], [/cochin|ernakulam/, "1272018"],
  [/aurangabad|sambhajinagar/, "1278149"], [/jalgaon/, "1269407"],
  [/bhiwandi|dhamang|mumbai/, "1275901"], [/kalmeshwar|nagpur/, "1268344"],
  [/nashik/, "1261731"], [/chakan|mahalung|pune/, "1274914"],
  [/indore/, "1269743"], [/rewa|satna/, "1257022"], [/balasore/, "1277599"],
  [/ludhiana/, "1264728"], [/pondicherry|puducherry/, "1259425"],
  [/chomu|jaipur/, "1274496"], [/jodhpur/, "1268865"], [/udaipur/, "1253986"],
  [/shamshab/, "7648816"], [/hyderabad/, "1269843"], [/suryapet|suriapet/, "1255344"],
  [/chennai|thamaripakk/, "1264527"], [/coimbatore/, "1273865"],
  [/hosur/, "1269934"], [/madurai/, "1264521"], [/chandauli|varanasi/, "1253405"],
  [/dadri/, "1273724"], [/bhimsen|kanpur/, "1275932"], [/haridwar/, "1270351"],
  [/rudrapur|udham singh/, "8740322"], [/kolkata|howrah/, "1270396"],
  [/^delhi/, "1273294"], [/^surat/, "1255364"], [/^ahmedabad/, "1279233"],
];

function distanceKm([latA, lonA], [latB, lonB]) {
  const radians = Math.PI / 180;
  const a = Math.sin((latB - latA) * radians / 2) ** 2
    + Math.cos(latA * radians) * Math.cos(latB * radians) * Math.sin((lonB - lonA) * radians / 2) ** 2;
  return 12742 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function nearbyDepot(rows, grade, cityId) {
  const origin = coordinates.get(cityId);
  if (!origin || !grade) return null;
  const depots = locationsForGrade(rows, grade);
  const mapped = depots.flatMap((depot) => {
    const match = depotLocalities.find(([pattern]) => pattern.test(normalize(depot.name)));
    const point = coordinates.get(match?.[1]);
    return point ? [{ ...depot, distance: distanceKm(origin, point) }] : [];
  });
  mapped.sort((a, b) => a.distance - b.distance || a.label.localeCompare(b.label));
  return mapped.length ? { ...mapped[0], partial: mapped.length < depots.length } : null;
}

export function locationsForGrade(rows, grade) {
  const byLocation = new Map();
  for (const row of rows) {
    if (row.grade !== grade) continue;
    for (const [name, state, price] of row.locations) {
      const id = JSON.stringify([name, state]);
      if (!byLocation.has(id)) byLocation.set(id, { id, name, label: state ? name + ", " + state : name, prices: new Set() });
      byLocation.get(id).prices.add(price);
    }
  }
  return [...byLocation.values()].map(({ prices, ...location }) => ({
    ...location, prices: [...prices].sort((a, b) => a - b),
  })).sort((a, b) => a.label.localeCompare(b.label));
}
