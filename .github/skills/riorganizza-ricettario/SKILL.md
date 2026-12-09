---
name: riorganizza-ricettario
description: Riorganizza categorie, titoli e percorsi di ricette esistenti su richiesta esplicita, preservando id e contenuti non coinvolti.
---

# Riorganizzare il ricettario

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Richiesta esplicita dell'utente, catalogo attuale, JSON completi delle ricette
coinvolte e stato Git.

## Unica responsabilita'

Preparare e applicare una riorganizzazione approvata senza cambiare i contenuti
delle ricette.

1. Identifica le ricette tramite catalogo e id; leggi ogni JSON completo.
   Se identita', categoria o percorso sono ambigui, chiedi chiarimento.
2. Controlla `git status --short`. Conserva lo stato iniziale; se catalogo,
   sorgenti o destinazioni sono coinvolti in modifiche preesistenti, fermati.
3. Per ogni ricetta registra in un piano temporaneo:
   `id`, nome, categoria e file originali e proposti, e SHA-256 minuscola
   del JSON originale (per esempio con `Get-FileHash -Algorithm SHA256`).
   Registra anche SHA-256 del catalogo.
4. Verifica che gli id sorgente siano unici, che i riferimenti del catalogo
   corrispondano ai file letti, che le destinazioni non esistano e che i
   nomi di categoria proposti non siano duplicati tra fratelli.
   Mantieni gli id. Non cambiare ingredienti, resa, gruppi, passi, note o
   altri dati non richiesti.
5. Mostra prima/dopo di ogni nome, categoria e percorso, la lista completa
   dei file toccati e gli id mantenuti. Chiedi conferma esplicita per questa
   precisa versione; la richiesta iniziale di riorganizzazione non basta.
6. Subito prima della patch ricalcola tutte le impronte e verifica che le
   destinazioni siano ancora libere. Se qualcosa e' cambiato, fermati e
   prepara una nuova anteprima.
7. Applica con una singola patch il catalogo e tutti i JSON coinvolti.
   Non sovrascrivere file e non cancellare ricette. In caso di applicazione
   parziale, ispeziona lo stato reale e segnalalo senza rollback automatico.
8. Esegui `verifica-ricettario`.

## Output

Restituisci `status`: `ok`, `needs-input` o `error`; `data`:
`{ moves: [{ id, from, to }], applied }` e `issues` secondo il contratto.
`ok` con `applied: true` significa riorganizzata, non ancora verificata.
Restituisci `needs-input` per prerequisiti mancanti, `error` per errori.

## Limiti e arresto

Questa skill non modifica ingredienti o altri contenuti della ricetta,
non genera id, non risolve collisioni scegliendo suffissi e non elimina dati.
Non eseguire commit, push o deploy.
