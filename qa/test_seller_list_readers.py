"""The old seller list is read by nothing new (wave 5, slice 5.3b).

Since 5.3b the one list of sellers is the people with the Sells tick in Access (acc_sellers); a seller's spellings are
read through acc_person_of and acc_seller_names. The old list (crm_sales_reps, a view since 5.3b5 over the stored rows
crm_rep_names, and the old spellings crm_rep_aliases) stays only for the Colibri loaders and for the resolver behind
the person links. Since follow-up 5.5 the Colibri loaders (ops_load_tickets, the crm_import_* functions that write the
purchase history) are switched off: closed to the services and kept for review, so they are still on the allow-list. This test fails when one of those three names appears in a function file (db/functions/*.sql) or a
service (*/src/**/index.ts, */api/**/index.ts) that is not on the allow-list below. A new reader reads the person
links instead (acc_sellers, acc_seller_names, acc_seller_label, acc_person_of).

The view acc_seller_names also reads the stored rows; it is defined in its migration
(db/migrations/20261230_acc_w5_03b1_foundation.sql), not in a file this test reads.
"""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent

NAMES = re.compile(r'\b(crm_sales_reps|crm_rep_names|crm_rep_aliases)\b')

# The functions that may read or write the old list, and why.
ALLOWED_FUNCTIONS = {
    'acc_person_of',               # the resolver: a stored name -> the person
    'acc_rep_person',              # the person a row of the list stands for
    'acc_fill_seller_list_links',  # keeps the list's person links filled
    'acc_seller_list_write',       # the view's INSTEAD OF trigger: writes go to crm_rep_names
    'acc_seller_pick',             # the store's spellings (no person) when a writer picks a seller
    'acc_save_person',             # a sales rep name may not be the store's or another seller's spelling
    'ops_load_tickets',            # the Colibri ticket loader (old spellings -> the source name); switched off in 5.5
    'crm_rep_source',              # the Colibri import's seller -> the source name
}
ALLOWED_FUNCTION_PREFIXES = ('crm_import_',)  # the Colibri import: adds a seller, its undo takes it away; switched off in 5.5
ALLOWED_SERVICES = {'crm/src/import-api/index.ts'}  # the loading service (since 5.5 it refuses a Colibri ticket load)


def function_files(root):
    return sorted((root / 'db' / 'functions').glob('*.sql'))


def service_files(root):
    found = set(root.glob('*/src/**/index.ts')) | set(root.glob('*/api/**/index.ts'))
    return sorted(p for p in found if 'node_modules' not in p.parts)


def readers(root):
    """Every file that names the old list and is not allowed to, with the first line that does."""
    out = []
    for path in function_files(root):
        name = path.stem
        if name in ALLOWED_FUNCTIONS or name.startswith(ALLOWED_FUNCTION_PREFIXES):
            continue
        out += first_hit(root, path)
    for path in service_files(root):
        if path.relative_to(root).as_posix() in ALLOWED_SERVICES:
            continue
        out += first_hit(root, path)
    return out


def first_hit(root, path):
    for no, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        if NAMES.search(line):
            return [f'{path.relative_to(root).as_posix()}:{no}: {line.strip()[:160]}']
    return []


class SellerListReaders(unittest.TestCase):
    def test_nothing_new_reads_the_old_seller_list(self):
        hits = readers(ROOT)
        self.assertEqual(hits, [], 'the old seller list is read outside the allow-list (read acc_sellers, acc_seller_names '
                         'or acc_person_of instead, or add the file to qa/test_seller_list_readers.py with a reason):\n'
                         + '\n'.join(hits))

    def test_the_allowed_files_are_there(self):
        # a renamed or removed function leaves its entry behind: the list must name files that exist
        names = {p.stem for p in function_files(ROOT)}
        self.assertEqual(sorted(ALLOWED_FUNCTIONS - names), [], 'allow-list entries with no function file')
        self.assertTrue(any(n.startswith(ALLOWED_FUNCTION_PREFIXES) for n in names), 'no crm_import_* function file')
        for s in ALLOWED_SERVICES:
            self.assertTrue((ROOT / s).is_file(), f'{s} is not there')

    def test_the_guard_sees_a_new_reader(self):
        # the scan itself: a function file and a service that name each of the three are found, an allowed one is not
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            (root / 'db' / 'functions').mkdir(parents=True)
            (root / 'zz' / 'src' / 'api').mkdir(parents=True)
            (root / 'crm' / 'src' / 'import-api').mkdir(parents=True)
            (root / 'db' / 'functions' / 'zz_reader.sql').write_text('select label from crm_rep_names;\n', encoding='utf-8')
            (root / 'db' / 'functions' / 'zz_alias.sql').write_text('select 1\nfrom crm_rep_aliases a;\n', encoding='utf-8')
            (root / 'db' / 'functions' / 'acc_person_of.sql').write_text('from crm_sales_reps r\n', encoding='utf-8')
            (root / 'db' / 'functions' / 'crm_import_zz.sql').write_text('insert into crm_sales_reps\n', encoding='utf-8')
            (root / 'db' / 'functions' / 'zz_clean.sql').write_text('select * from acc_sellers; -- crm_sales_repsx\n', encoding='utf-8')
            (root / 'zz' / 'src' / 'api' / 'index.ts').write_text('await select("crm_sales_reps?select=label");\n', encoding='utf-8')
            (root / 'crm' / 'src' / 'import-api' / 'index.ts').write_text('// crm_sales_reps\n', encoding='utf-8')
            self.assertEqual(readers(root), [
                'db/functions/zz_alias.sql:2: from crm_rep_aliases a;',
                'db/functions/zz_reader.sql:1: select label from crm_rep_names;',
                'zz/src/api/index.ts:1: await select("crm_sales_reps?select=label");'])


if __name__ == '__main__':
    unittest.main()
