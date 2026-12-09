---
name: verifica-ricettario
description: Verifica l'integrazione di una ricetta salvata eseguendo i test e controllando il diff. Usare dopo il salvataggio senza correggere file o pubblicare.
---

# Verificare il ricettario

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Piano approvato, percorsi salvati ed elenco delle modifiche preesistenti
raccolto dall'orchestratore. Il piano puo' riguardare un'aggiunta,
un aggiornamento, una riorganizzazione o un'eliminazione.

## Unica responsabilita'

Verificare che l'operazione salvata sia integrata correttamente.

1. Dalla radice esegui `npm test` e conserva il codice di uscita.
2. Esegui `git --no-pager diff --check` e ispeziona stato e diff di tutti i
   percorsi coinvolti. Ricorda che i nuovi file non tracciati non appaiono
   nel normale diff: leggili direttamente.
3. Per aggiunte e modifiche controlla che il JSON corrisponda al piano, che
   il catalogo lo referenzi una sola volta nella categoria approvata e che
   non siano stati aggiunti dati di lavoro, fonti private o valori inventati.
4. Confronta i file cambiati con lo stato iniziale: non attribuire
   all'importazione modifiche preesistenti e segnala quelle inattese.
5. Per un aggiornamento verifica che solo il JSON della ricetta sia cambiato,
   che il catalogo sia invariato e che il confronto con lo snapshot riguardi
   esattamente `changedFields`. Controlla anche i dati conservati all'interno
   dei campi composti come `groups`, secondo la richiesta approvata.
6. Per una riorganizzazione verifica che ogni id sia presente una sola volta,
   che il catalogo riporti esattamente nomi, categorie e percorsi approvati,
   che i JSON siano nelle nuove destinazioni e che i contenuti siano invariati
   salvo i campi esplicitamente approvati.
7. Per un'eliminazione verifica che id e percorso non siano piu' presenti nel
   catalogo, che il JSON approvato sia assente e che, rispetto allo snapshot,
   il catalogo sia invariato salvo la rimozione del riferimento approvato.
   Verifica che categorie e altre ricette non siano state eliminate.

## Output

`data`: `{ tests, diffCheck, planMatches, unexpectedChanges }`.
Riporta i comandi effettivamente eseguiti e il loro esito.
Un test fallito, una differenza dal piano o un controllo non eseguibile
produce `error`: l'operazione e' applicata ma non verificata.

## Limiti e arresto

Non correggere dati o test, non ignorare errori e non effettuare rollback.
Non rieseguire la validazione pre-importazione sullo stesso piano dopo il
salvataggio: il rifiuto per duplicato e file esistente sarebbe previsto.
Non eseguire commit, push, deploy o richieste di rete.
