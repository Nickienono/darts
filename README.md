# Dart Trainer — LEESMIJ

Gratis dart-trainer voor je telefoon, met camera die ziet waar je pijlen landen.

- **App voor je telefoon:** https://nickienono.github.io/darts/
- **Scherm voor je computer:** https://nickienono.github.io/darts/kijk.html

Allebei werken overal waar je internet hebt. Je hoeft niets te installeren.

## Telefoon instellen

1. Open https://nickienono.github.io/darts/ in Chrome.
2. Tik op **⋮ → Toevoegen aan startscherm**.
3. Open de app via het icoontje, ga naar **Camera**, geef toestemming en kalibreer het bord.
4. Zet je telefoon in de standaard. Met de camera aan vult de app je pijlen zelf in.

## Koppelen met je computer

1. Open op je telefoon de tab **Koppel** en tik op **Maak koppelcode** (6 cijfers, 10 minuten geldig, werkt één keer).
2. Open op je computer https://nickienono.github.io/darts/kijk.html en vul de code in.
3. Je computer krijgt een **eigen unieke sleutel** en onthoudt die. Je hoeft dus maar één keer te koppelen.

Op je computer zie je dan live:
- het spel dat je speelt, met je score;
- waar je **laatste 3 pijlen** op het bord zitten;
- je **scores per spel**.

Heeft de camera een pijl fout gelezen? Klik op **Wijzig** op je computer, of tik op je telefoon op de pijl in het spel.

**Ontkoppelen:** in de Koppel-tab op je telefoon (per computer), of op de computer ("Deze computer ontkoppelen").

## Hoe werkt het koppelen?

Telefoon en computer sturen berichten via een gratis openbare berichtendienst (MQTT: HiveMQ, met EMQX als reserve).
Alles is **end-to-end versleuteld** (AES-256): de dienst ziet alleen onleesbare tekst.
Bij het koppelen maken telefoon en computer samen een geheime sleutel (ECDH). Die gaat nooit over het internet.
Elke computer krijgt een eigen kanaal en sleutel. Ontkoppel je er één, dan kan die computer niets meer lezen.

Je scores staan zelf alleen op je telefoon. De computer krijgt een versleutelde kopie.
