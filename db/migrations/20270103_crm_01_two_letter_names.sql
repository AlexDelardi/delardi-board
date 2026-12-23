-- CRM and Cash Registry, wave 6, slice 6.4: a client's name needs two letters, not three characters.
-- crm_client_add (the CRM's "Add a client" and a new client of a till sale) refused «Ян» and "Li" and took "123". From
-- now on a name needs at least two letters of any script. The sentence of the refusal is the same as before, word for
-- word ("Write the client's name."): the till knows its refusals by their sentences. Nothing else in the function
-- changes, and no other function, table, row or right does: records on file keep their names whatever they are, and a
-- suspended sale keeps the form it holds.
-- Run it before the pages of 6.4 go live: they let a two-letter name through, and the older function would refuse it at
-- Post. The older pages work with the new function. Safe to run twice; no table is locked.
-- Undo: db/rollback/crm_two_letter_names_rollback.sql. Test: db/tests/crm_t5_two_letter_names.sql.
-- Like every migration here, this file has no "begin" and "commit" of its own (db/dev/make_paste.sh makes the paste).
set local lock_timeout = '5s';

-- the database must know a letter of any script when it sees one (its locale says so); stops here, nothing changed, if not
do $$ begin
  if not ('Ян' ~ '[[:alpha:]].*[[:alpha:]]' and 'Li' ~ '[[:alpha:]].*[[:alpha:]]' and 'O''B' ~ '[[:alpha:]].*[[:alpha:]]' and 'Ўқ' ~ '[[:alpha:]].*[[:alpha:]]')
     or 'Я.' ~ '[[:alpha:]].*[[:alpha:]]' or '12' ~ '[[:alpha:]].*[[:alpha:]]' or '— —' ~ '[[:alpha:]].*[[:alpha:]]' then
    raise exception 'this database does not tell letters from signs: nothing was changed';
  end if;
end $$;

-- include: db/functions/crm_client_add.sql
