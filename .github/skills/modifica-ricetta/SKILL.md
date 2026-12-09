---
name: modifica-ricetta
description: Applica modifiche approvate a una ricetta esistente preservando i dati non coinvolti. Usare per integrare il procedimento o correggere contenuti dopo validazione e conferma del confronto prima/dopo.
---

# Modificare una ricetta

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Piano con `operation: "update"`, esito positivo di `valida-ricetta`,
snapshot originale e conferma esplicita dell'utente sul confronto prima/dopo.

## Unica responsabilita'

Applicare la modifica approvata al solo JSON della ricetta esistente.

1. Verifica che il consenso riguardi esattamente il piano validato e
   l'elenco `changedFields`. Non basta una richiesta generica di modifica.
2. Ripeti il comando del validatore sul piano invariato. Confronta
   `planSha256`, `catalogSha256` e `originalSha256` con l'esito approvato.
   Qualsiasi differenza invalida il consenso: fermati senza scrivere.
3. Rileggi il file e lo stato Git. Se ci sono modifiche inattese, fermati.
4. Applica una patch mirata al solo JSON indicato. Copia esattamente i
   contenuti approvati; conserva gli altri dati, ordine e formattazione.
   Non cambiare catalogo, nome, id, categoria, percorso o `isExample`.
5. Se l'applicazione fallisce o e' parziale, segnala lo stato reale del file.
   Non riprovare sovrascrivendo tutto e non effettuare rollback automatici.

## Output

`data`: `{ recipeFile, changedFields, applied }`.
`ok` con `applied: true` significa modificata, non ancora verificata.
Restituisci `needs-input` per prerequisiti mancanti, `error` per errori operativi.

## Limiti e arresto

Non estrarre dati, normalizzare misure o costruire la bozza in questa skill:
sono compiti delle skill precedenti e dell'orchestratore. Non riscrivere
ingredienti se si sta aggiungendo soltanto il procedimento. Non cancellare
contenuti perche' assenti dalla nuova fonte: serve una richiesta esplicita
e una cancellazione evidenziata nell'anteprima.
Non eseguire test, commit, push o deploy; la verifica successiva spetta
a `verifica-ricettario`. Rinomine, spostamenti ed eliminazioni sono fuori ambito.
