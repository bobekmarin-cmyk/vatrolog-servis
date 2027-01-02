# Javni registri kupaca

Odvojena baza javnih podataka za CTS, RNO, TJV i RKP. Aplikacija samo čita. Uvoz piše isključivo u javnu bazu. Privatni kupci, `prisma/schema.prisma` i `DATABASE_URL` ostaju netaknuti.

RNO je pripremljen, ali **isključen** dok se ne potvrde uvjeti ponovne uporabe i svježina. Ostala tri izvora rade neovisno.

## Okolina

```env
PUBLIC_REGISTERS_DATABASE_URL=postgresql://.../vatrolog_public_registers
# RNO ostaje isključen dok nije 1
# PUBLIC_REGISTERS_ENABLE_RNO=1
```

`PUBLIC_REGISTERS_DATABASE_URL` mora pokazivati na drugu bazu od `DATABASE_URL`. Ime `vatrolog_db` je odbijeno.

## Migracija i uvoz

Ista naredba služi za nadzirani prvi uvoz, ponovni pokušaj jednog izvora i tjedni posao. Preuzimanje se nikad ne pokreće u korisničkom HTTP zahtjevu.

```bash
npm run registries:migrate
npm run registries:sync -- --source=all
npm run registries:sync -- --source=CTS
npm run registries:sync -- --source=RKP
```

Lokalne fixture datoteke:

```bash
npm run registries:sync -- --source=all --from-dir=scripts/fixtures/public-registers --min-rows=1
```

`--prepare-rno` dopušta probni uvoz RNO-a u javnu bazu. Pretraga i `getPublicRegisterRecord` i dalje tretiraju RNO kao `disabled` dok `PUBLIC_REGISTERS_ENABLE_RNO=1`.

Ako jedan izvor padne, ostaje zadnja dobra verzija tog izvora, greška se evidentira, ostali izvori nastavljaju. Isti sadržaj ne umnožava retke. Za RKP sve četiri XLSX datoteke čine jednu verziju.

## Tjedni raspored

Predloženi raspored, **nije aktiviran** ovom izmjenom:

- zona: Europe/Zagreb
- vrijeme: nedjelja 03:00
- cron: `0 3 * * 0`
- naredba: `npm run registries:sync -- --source=all`

Jedan raspored, bez paralelnog pokretanja istog izvora. Tjedna provjera ne znači da je izdavač objavio nove podatke. Izvor je `stale` ako zadnji uspjeh stariji od 14 dana ili ako je zadnji pokušaj pao, a zadnja dobra verzija i dalje postoji.

## API i knjižnica

Autentificirani `GET /api/customers/public-registers?q=...` ili `?source=CTS&key=...`.

```ts
searchPublicRegisters({ q?: string; source?: PublicRegisterSource; key?: string })
getPublicRegisterRecord(source, key) // redak ili null
```

Ugovor je u `src/lib/publicRegisterContract.ts`.

## Test

Samo izolirani Postgres, nikad `vatrolog_db`:

```bash
PUBLIC_REGISTERS_DATABASE_URL=postgresql://kupci_registri@127.0.0.1:55432/vatrolog_public_registers_test \
  npm run test:public-registers
```
