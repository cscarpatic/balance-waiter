# 🍽️ Balance Waiter

Gioco browser che simula un cameriere che deve portare un vassoio senza far cadere nulla, usando l’**inclinazione di iPhone/iPad**.

## Come si gioca

- **Mobile (iPhone / iPad)**: Inclina il dispositivo per bilanciare gli oggetti sul vassoio.
- **Desktop**: Muovi il mouse per simulare l’inclinazione.
- Completa il percorso **Cucina → Tavolo → Cucina** nel minor tempo possibile.
- Se tutti gli oggetti cadono, perdi.

## Controlli tecnici

- Usa la **Device Orientation API** (`deviceorientation`)
- Su iOS 13+ richiede il permesso esplicito (c’è un pulsante dedicato)
- Funziona offline una volta caricato

## Come pubblicarlo su GitHub Pages

1. Crea un nuovo repository su GitHub (es. `balance-waiter`)
2. Carica questi file nella root del repository:
   - `index.html`
   - `style.css`
   - `game.js`
3. Vai su **Settings → Pages**
4. Source: **Deploy from a branch** → scegli `main` (o `master`) e cartella `/ (root)`
5. Dopo 1-2 minuti il gioco sarà online all’indirizzo:
   `https://TUO-USERNAME.github.io/balance-waiter/`

### Alternativa rapida con GitHub CLI

```bash
gh repo create balance-waiter --public --source=. --remote=origin --push
```

Poi abilita Pages dalle impostazioni del repository.

## Note

- Il gioco è pure client-side (HTML + CSS + JS). Nessun backend.
- Funziona meglio in modalità schermo intero / “Aggiungi a Home Screen” su iOS.
- Su desktop l’inclinazione è simulata con il mouse (utile per testare).

Buon divertimento!
