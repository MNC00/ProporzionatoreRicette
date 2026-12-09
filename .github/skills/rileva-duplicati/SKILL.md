---
name: rileva-duplicati
description: Cerca ricette gia presenti e collisioni di nome, identificativo o percorso. Usare prima della validazione per proporre una destinazione nuova senza sovrascritture.
---

# Rilevare duplicati

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Bozza, categoria proposta, catalogo attuale e file presenti in recipes/.

## Unica responsabilita'

Determinare se l'aggiunta e la sua identita' confliggono con ricette esistenti.

1. Leggi i riferimenti di tutto il catalogo, non soltanto della categoria.
2. Proponi uno slug del titolo: minuscole ASCII, accenti traslitterati,
   parole separate da trattini. L'id e' univoco nell'intero ricettario.
3. Proponi `file` sotto le cartelle della categoria, terminante in `<id>.json`.
   Riusa le convenzioni dei percorsi esistenti.
4. Cerca collisioni di id, percorso e titolo, ignorando differenze
   cosmetiche di maiuscole, accenti e punteggiatura.
5. Per nomi simili confronta anche ingredienti, dosi e resa delle ricette
   candidate. Non dichiarare un duplicato solo per un ingrediente comune.
6. Controlla anche se il file destinazione esiste senza essere nel catalogo.
7. Se sembra la stessa ricetta, segnala il possibile duplicato e chiedi
   una decisione. Una variante distinta richiede un nome e id significativi
   confermati, non un suffisso numerico usato per aggirare il controllo.

## Output

`data`: `{ id, file, candidates: [{ id, file, reason }], conflicts }`.
Collisioni o possibili duplicati non risolti producono `needs-input`.

## Limiti e arresto

Non scrivere file, modificare categorie, fondere ingredienti o sostituire
ricette. Se l'utente vuole aggiornare una ricetta esistente, passa il caso
all'orchestratore per il flusso esplicito di aggiornamento, mai trasformare
automaticamente il duplicato in un'autorizzazione a sovrascrivere.
