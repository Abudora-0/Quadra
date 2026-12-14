// Goes in front of the user's script, which Rust has marked statement by statement.
// The shell runs the whole file, so database calls behave as they do at its prompt.
db = db.getSiblingDB(process.env.QUADRA_DB);
const __quadra = {
  statement: null,
  limit: 200,
  send(data) {
    print('@@quadra@@' + EJSON.stringify(data, { relaxed: true }));
  },
  // Printed as well, so whatever the script prints next is put under this statement
  at(statement) {
    this.statement = statement;
    this.send({ at: statement });
  },
  use(name) {
    db = db.getSiblingDB(name);
    return 'switched to db ' + name;
  },
  databases() {
    const all = db.adminCommand({ listDatabases: 1, nameOnly: true }).databases;
    return all.map((found) => found.name).filter((name) => !['admin', 'config', 'local'].includes(name));
  },
  show(value) {
    if (value === undefined) return;
    let docs = [value];
    let more = false;
    let found = false;
    if (value && typeof value.hasNext === 'function') {
      docs = [];
      found = true;
      while (docs.length < this.limit && value.hasNext()) docs.push(value.next());
      more = value.hasNext();
    } else if (Array.isArray(value)) {
      found = true;
      docs = value.slice(0, this.limit);
      more = value.length > this.limit;
    }
    try {
      this.send({ statement: this.statement, docs, more, found });
    } catch {
      // Things like db itself cannot be written as JSON
      this.send({ statement: this.statement, docs: [String(value)], more: false, found: false });
    }
  },
  fail(error) {
    this.send({ statement: this.statement, error: String((error && error.message) || error) });
  },
  // What the sidebar shows, read after the script in case it changed something
  end() {
    const collections = db
      .getCollectionInfos({}, { nameOnly: true })
      .filter((found) => !found.name.startsWith('system.'))
      .map((found) => ({
        name: found.name,
        count: found.type === 'view' ? null : db.getCollection(found.name).estimatedDocumentCount(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.send({ database: db.getName(), databases: this.databases(), collections });
  },
};
