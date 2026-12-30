# Dart Trainer — LEESMIJ

Gratis dart-trainer voor je telefoon, met camera die ziet waar je pijlen landen.

- **Online versie (zonder koppelen):** https://nickienono.github.io/darts/
- **Thuis-versie (met koppelen aan je computer):** draait op je eigen telefoon, zie hieronder.

## Thuis hosten op je telefoon (eenmalig, ± 5 minuten)

1. Installeer **Termux** via **F-Droid** (f-droid.org → zoek "Termux").
   Neem niet de versie uit de Play Store, die is verouderd.
2. Open Termux en typ (regel voor regel, met Enter):

   ```
   pkg update -y && pkg install -y python git
   git clone https://github.com/Nickienono/darts
   cd darts
   bash start.sh
   ```

3. Laat Termux openstaan op de achtergrond. Open **Chrome** op je telefoon en ga naar:

   **http://localhost:8080**

   Tik op **⋮ → Toevoegen aan startscherm**. Vanaf nu open je de app via dat icoontje.
4. Ga in de app naar **Camera**, geef toestemming en kalibreer het bord.

**Daarna, elke keer dat je wilt darten:** open Termux en typ `cd darts && bash start.sh`.
Het script haalt ook automatisch de nieuwste versie op.

## Koppelen met je computer

1. Computer en telefoon zitten op **hetzelfde wifi-netwerk**.
2. Open op je telefoon de tab **Koppel** en tik op **Maak koppelcode** (6 cijfers, 10 minuten geldig, werkt één keer).
3. Open op je computer het adres dat de Koppel-tab laat zien, bijvoorbeeld `http://192.168.1.23:8080/kijk.html`.
4. Vul de code in. Je computer krijgt een **eigen unieke sleutel** en onthoudt die. Je hoeft dus maar één keer te koppelen.

Op je computer zie je dan live:
- het spel dat je speelt, met je score;
- waar je **laatste 3 pijlen** op het bord zitten;
- je **scores per spel**.

Heeft de camera een pijl fout gelezen? Klik op **Wijzig** op je computer, of tik op je telefoon op de pijl in het spel.

**Ontkoppelen:** in de Koppel-tab op je telefoon ("Alles ontkoppelen"), of op de computer ("Deze computer ontkoppelen").

## Goed om te weten

- Je gegevens blijven **thuis**: op je telefoon en in `data.json` in de map `darts`. Niets gaat naar internet.
- De thuis-versie (`localhost:8080`) en de online versie (`github.io`) hebben elk hun **eigen stats**.
- Doet de server niets meer? Kijk of Termux nog draait. Batterijbesparing kan Termux soms stoppen:
  zet in Android-instellingen voor Termux de batterij op **Onbeperkt**.
