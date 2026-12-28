// Fictional records shared by the public QR, workshop and customer demos.
export const hotel = "Adriatic Hotel";
export const order = "26-09-001";
export const due = "09/2027";
export const steps = ["Primka", "Servis", "Upisnik", "Otpremnica"];

const equipment = [
  { make: "PASTOR TVA", type: "P9+", sn: "066825", year: "2018", place: "Recepcija", part: "Brtva ventila", up: "2028" },
  { make: "KLALEDA", type: "CO₂-5", sn: "083149", year: "2021", place: "Server soba", part: "Osigurač", up: "2031", internal: true },
  { make: "PASTOR TVA", type: "S6", sn: "054214", year: "2022", place: "Hodnik", part: "Brtva zatvarača", up: "2027" },
  { make: "KLALEDA", type: "FX6", sn: "11141", year: "2021", place: "Kuhinja", part: "Brtva ventila", up: "2031", internal: true },
  { make: "PASTOR TVA", type: "P6", sn: "031045", year: "2024", place: "Garaža", part: "—", up: "2029" },
  { make: "PASTOR TVA", type: "P9+", sn: "066829", year: "2018", place: "Restoran", part: "Brtva ventila", up: "2028" },
  { make: "KLALEDA", type: "CO₂-5", sn: "083152", year: "2023", place: "Strojarnica", part: "—", up: "2028" },
  { make: "PASTOR TVA", type: "S6", sn: "054215", year: "2022", place: "Hodnik", part: "Brtva zatvarača", up: "2027" },
];

export const items = equipment.map((item, i) => ({
  ...item,
  name: `${item.make} ${item.type}`,
  internal: item.internal ?? false,
  code: String(1050003 + i).padStart(8, "0"),
  label: String(247524220 + i),
}));
