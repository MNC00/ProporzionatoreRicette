---
name: elimina-ricetta
description: Prepara e applica l'eliminazione esplicitamente richiesta e confermata di una ricetta, preservando il resto del ricettario.
---

# Eliminare una ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md), in particolare
la sezione sull'eliminazione. Questa skill opera su una ricetta alla volta.

## Input

Richiesta esplicita, identita' della ricetta, catalogo, JSON completo e
stato Git. Per applicare la patch servono il piano controllato e la conferma
esplicita dell'utente sull'anteprima esatta.

## Responsabilita'

1. Individua nel catalogo un solo riferimento per id e percorso. Leggi il
   JSON completo e controlla che id e nome corrispondano al catalogo. Se la
   ricetta e' ambigua, il percorso e' condiviso o i dati non coincidono,
   fermati e chiedi chiarimento. Non trattare una richiesta di modificare un
   ingrediente o passaggio come eliminazione dell'intera ricetta.
2. Controlla `git status --short`: se catalogo o JSON sono gia' modificati,
   fermati e chiedi come procedere. Verifica che il file sia interno a
   `recipes/`, regolare e raggiungibile senza collegamenti simbolici.
3. Conserva nella sessione gli snapshot del catalogo e della ricetta e un
   piano `delete` come definito dal contratto. Calcola le impronte SHA-256
   dei byte del catalogo e della ricetta; non usare il validatore di aggiunte
   e aggiornamenti.
4. Mostra nome, id, categoria, percorso, contenuto completo da eliminare,
   file toccati e conservazione della categoria. Chiedi una conferma
   esplicita separata per l'eliminazione precisa. Un consenso generico o
   una richiesta iniziale non bastano.
5. Dopo il consenso, rileggi stato Git, catalogo e file; ripeti i controlli
   di identita', unicita', percorso e impronte. Se qualcosa cambia, fermati
   senza scrivere e chiedi una nuova conferma su una nuova anteprima.
6. Applica una sola patch al catalogo e al JSON approvati: rimuovi il solo
   riferimento e il solo file della ricetta. Conserva tutte le categorie e
   gli altri dati; non eliminare cartelle o altri file. Se la patch fallisce
   o e' parziale, ispeziona e segnala lo stato reale, senza rollback.

## Output

Restituisci `status`: `ok`, `needs-input` o `error`; `data`:
`{ id, recipeFile, catalogFile, applied }` e `issues` secondo il contratto.
`ok` con `applied: true` significa eliminata, non ancora verificata.
La verifica successiva spetta a `verifica-ricettario`.

## Limiti

Non cancellare senza richiesta esplicita e conferma dell'anteprima. Non
eliminare categorie, altre ricette o file ausiliari. Non eseguire commit,
push o deploy e non promettere il recupero automatico della ricetta.
