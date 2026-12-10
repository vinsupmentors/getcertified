const db = require('./db');
const bcrypt = require('bcryptjs');

const now = () => new Date().toISOString();

async function runSeed() {

async function upsertDomain(slug, name, order_index) {
  await db.prepare(`INSERT INTO domains (slug, name, order_index) VALUES (?,?,?)
    ON CONFLICT(slug) DO UPDATE SET name=excluded.name, order_index=excluded.order_index`)
    .run(slug, name, order_index);
  return db.prepare('SELECT * FROM domains WHERE slug=?').get(slug);
}

async function upsertSubject(domainId, slug, name, order_index) {
  await db.prepare(`INSERT INTO subjects (domain_id, slug, name, order_index) VALUES (?,?,?,?)
    ON CONFLICT(domain_id, slug) DO UPDATE SET name=excluded.name, order_index=excluded.order_index`)
    .run(domainId, slug, name, order_index);
  return db.prepare('SELECT * FROM subjects WHERE domain_id=? AND slug=?').get(domainId, slug);
}

async function upsertSet(subjectId, setNo, questions, uploadedBy) {
  const existing = await db.prepare('SELECT * FROM question_sets WHERE subject_id=? AND set_no=?').get(subjectId, setNo);
  let setId;
  if (existing) {
    setId = existing.id;
    await db.prepare('DELETE FROM questions WHERE set_id=?').run(setId);
    await db.prepare(`UPDATE question_sets SET status='published', question_count=?, updated_at=?, uploaded_by=? WHERE id=?`)
      .run(questions.length, now(), uploadedBy, setId);
  } else {
    const info = await db.prepare(`INSERT INTO question_sets (subject_id, set_no, status, question_count, updated_at, uploaded_by)
      VALUES (?,?,'published',?,?,?)`).run(subjectId, setNo, questions.length, now(), uploadedBy);
    setId = info.lastInsertRowid;
  }
  const insertQ = db.prepare(`INSERT INTO questions
    (set_id, idx, question, option_a, option_b, option_c, option_d, correct_option, explanation)
    VALUES (?,?,?,?,?,?,?,?,?)`);
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    await insertQ.run(setId, i + 1, q.q, q.a, q.b, q.c, q.d, q.correct, q.exp || null);
  }
  // ensure empty sets 1..20 exist (status empty) so the admin grid is meaningful
  for (let n = 1; n <= 20; n++) {
    const has = await db.prepare('SELECT 1 FROM question_sets WHERE subject_id=? AND set_no=?').get(subjectId, n);
    if (!has) await db.prepare(`INSERT INTO question_sets (subject_id, set_no, status, question_count) VALUES (?,?,'empty',0)`).run(subjectId, n);
  }
  return setId;
}

// ---- Domains (the 9 tracks) ----
const domainDefs = [
  ['python-fullstack', 'Python Full Stack'],
  ['mern-fullstack', 'MERN Full Stack'],
  ['data-analyst', 'Data Analyst'],
  ['java-fullstack', 'Java Full Stack'],
  ['data-science', 'Data Science'],
  ['cloud-devops', 'Cloud & DevOps'],
  ['cybersecurity', 'Cybersecurity'],
  ['digital-marketing', 'Digital Marketing'],
  ['ui-ux', 'UI/UX'],
];
const domains = [];
for (let i = 0; i < domainDefs.length; i++) {
  const [slug, name] = domainDefs[i];
  domains.push(await upsertDomain(slug, name, i));
}

const mern = domains.find(d => d.slug === 'mern-fullstack');

// ---- Subjects for MERN Full Stack (fully wired for v1) ----
const subjects = [
  await upsertSubject(mern.id, 'html-css', 'HTML & CSS', 0),
  await upsertSubject(mern.id, 'javascript', 'JavaScript', 1),
  await upsertSubject(mern.id, 'react', 'React', 2),
  await upsertSubject(mern.id, 'node-express', 'Node & Express', 3),
  await upsertSubject(mern.id, 'mongodb', 'MongoDB', 4),
];

const bank = {
  'html-css': [
    [
      { q: 'Which tag is used to define an unordered list?', a: '<ul>', b: '<ol>', c: '<list>', d: '<li>', correct: 'A' },
      { q: 'Which CSS property sets the text size?', a: 'text-style', b: 'font-size', c: 'text-size', d: 'size', correct: 'B' },
      { q: 'Which attribute provides alternate text for an image?', a: 'title', b: 'src', c: 'alt', d: 'longdesc', correct: 'C' },
      { q: 'Which value makes an element a flex container?', a: 'block', b: 'inline', c: 'flex', d: 'grid-row', correct: 'C' },
      { q: 'Which selector targets an element with id "nav"?', a: '.nav', b: '#nav', c: '*nav', d: '&nav', correct: 'B' },
      { q: 'What does the box-sizing: border-box property include in an element\'s width?', a: 'Margin only', b: 'Padding and border', c: 'Margin and border', d: 'Nothing extra', correct: 'B' },
      { q: 'Which CSS unit is relative to the viewport width?', a: 'em', b: 'rem', c: 'vw', d: 'pt', correct: 'C' },
      { q: 'Which HTML5 element is used for navigation links?', a: '<nav>', b: '<section>', c: '<menu>', d: '<aside>', correct: 'A' },
    ],
    [
      { q: 'Which property controls space between flex items?', a: 'margin', b: 'gap', c: 'space', d: 'spacing', correct: 'B' },
      { q: 'What does z-index control?', a: 'Text color', b: 'Stacking order', c: 'Font weight', d: 'Element width', correct: 'B' },
      { q: 'Which tag embeds a scalable vector graphic directly in HTML?', a: '<img>', b: '<canvas>', c: '<svg>', d: '<picture>', correct: 'C' },
      { q: 'Which pseudo-class styles a link on hover?', a: ':focus', b: ':hover', c: ':active', d: ':visited', correct: 'B' },
      { q: 'Which display value hides an element and removes it from layout?', a: 'visibility:hidden', b: 'opacity:0', c: 'display:none', d: 'hidden:true', correct: 'C' },
      { q: 'What is the default position value of an element?', a: 'relative', b: 'static', c: 'absolute', d: 'fixed', correct: 'B' },
      { q: 'Which CSS property is used to create rounded corners?', a: 'corner-radius', b: 'border-radius', c: 'edge-radius', d: 'round', correct: 'B' },
      { q: 'Which meta tag makes a page responsive on mobile?', a: 'viewport', b: 'charset', c: 'robots', d: 'description', correct: 'A' },
    ],
  ],
  javascript: [
    [
      { q: 'Which keyword declares a block-scoped variable?', a: 'var', b: 'let', c: 'global', d: 'static', correct: 'B' },
      { q: 'What does === check that == does not?', a: 'Value only', b: 'Type and value', c: 'Reference only', d: 'Nothing different', correct: 'B' },
      { q: 'Which method converts a JSON string into a JS object?', a: 'JSON.stringify', b: 'JSON.parse', c: 'Object.assign', d: 'JSON.toObject', correct: 'B' },
      { q: 'What does Array.map() return?', a: 'A new array', b: 'A boolean', c: 'The same array mutated', d: 'undefined', correct: 'A' },
      { q: 'Which keyword creates a Promise that immediately resolves?', a: 'Promise.resolve()', b: 'Promise.immediate()', c: 'async.resolve()', d: 'Promise.done()', correct: 'A' },
      { q: 'What is the output of typeof null?', a: '"null"', b: '"undefined"', c: '"object"', d: '"number"', correct: 'C' },
      { q: 'Which array method removes the last element?', a: 'shift()', b: 'pop()', c: 'splice(0)', d: 'slice(-1)', correct: 'B' },
      { q: 'What does the spread operator (...) do with an array?', a: 'Reverses it', b: 'Expands its elements', c: 'Sorts it', d: 'Deletes it', correct: 'B' },
    ],
    [
      { q: 'Which function waits for a Promise to resolve inside an async function?', a: 'wait', b: 'await', c: 'hold', d: 'resolve', correct: 'B' },
      { q: 'What does Array.filter() return?', a: 'A single value', b: 'A new filtered array', c: 'An object', d: 'undefined', correct: 'B' },
      { q: 'Which statement stops a loop entirely?', a: 'continue', b: 'break', c: 'return', d: 'stop', correct: 'B' },
      { q: 'What is a closure?', a: 'A loop construct', b: 'A function with access to its outer scope', c: 'An error type', d: 'A CSS feature', correct: 'B' },
      { q: 'Which operator checks only value equality with type coercion?', a: '===', b: '==', c: '!==', d: '=>', correct: 'B' },
      { q: 'What does `this` refer to inside an arrow function?', a: 'Its own new binding', b: 'The enclosing scope\'s this', c: 'undefined always', d: 'The global window only', correct: 'B' },
      { q: 'Which method adds an element to the end of an array?', a: 'push()', b: 'pop()', c: 'shift()', d: 'unshift()', correct: 'A' },
      { q: 'What does JSON.stringify() do?', a: 'Parses JSON text', b: 'Converts a JS value to JSON text', c: 'Validates JSON', d: 'Removes whitespace', correct: 'B' },
    ],
  ],
  react: [
    [
      { q: 'Which hook lets a function component hold local state?', a: 'useEffect', b: 'useState', c: 'useRef', d: 'useMemo', correct: 'B' },
      { q: 'What does useEffect run after by default?', a: 'Every render', b: 'Only on unmount', c: 'Never', d: 'Only once ever', correct: 'A' },
      { q: 'What prop uniquely identifies list items in React?', a: 'id', b: 'key', c: 'ref', d: 'index', correct: 'B' },
      { q: 'How do you pass data from a parent to a child component?', a: 'State', b: 'Props', c: 'Context only', d: 'Refs', correct: 'B' },
      { q: 'Which hook memoizes an expensive calculation?', a: 'useMemo', b: 'useState', c: 'useCallback', d: 'useContext', correct: 'A' },
      { q: 'What does JSX compile down to?', a: 'HTML strings', b: 'React.createElement calls', c: 'CSS rules', d: 'JSON', correct: 'B' },
      { q: 'Which lifecycle hook equivalent runs cleanup in function components?', a: 'componentWillUnmount', b: 'The return function inside useEffect', c: 'useCleanup', d: 'onDestroy', correct: 'B' },
      { q: 'What is the virtual DOM?', a: 'A real browser API', b: 'An in-memory representation of the UI', c: 'A CSS engine', d: 'A database', correct: 'B' },
    ],
    [
      { q: 'Which hook accesses context values?', a: 'useReducer', b: 'useContext', c: 'useRef', d: 'useLayoutEffect', correct: 'B' },
      { q: 'What triggers a React component to re-render?', a: 'Changing a local variable', b: 'State or prop changes', c: 'Scrolling the page', d: 'Console logging', correct: 'B' },
      { q: 'Which hook gives a mutable reference that persists across renders?', a: 'useRef', b: 'useState', c: 'useMemo', d: 'useId', correct: 'A' },
      { q: 'What is a controlled input?', a: 'An input with no event handlers', b: 'An input whose value is driven by React state', c: 'A disabled input', d: 'An input using refs only', correct: 'B' },
      { q: 'Which method renders a React app into the DOM (React 18)?', a: 'ReactDOM.render', b: 'ReactDOM.createRoot(...).render', c: 'React.mount', d: 'App.start', correct: 'B' },
      { q: 'What does React.Fragment let you do?', a: 'Group elements without an extra DOM node', b: 'Create portals', c: 'Lazy-load components', d: 'Handle errors', correct: 'A' },
      { q: 'Which hook is best for complex state transitions?', a: 'useState', b: 'useReducer', c: 'useRef', d: 'useMemo', correct: 'B' },
      { q: 'What does "lifting state up" mean?', a: 'Moving state to a shared parent component', b: 'Using global variables', c: 'Removing state entirely', d: 'Using localStorage', correct: 'A' },
    ],
  ],
  'node-express': [
    [
      { q: 'Which method mounts Express middleware?', a: 'app.use', b: 'app.run', c: 'app.bind', d: 'app.load', correct: 'A' },
      { q: 'What does req.params contain?', a: 'Route parameters', b: 'Query string', c: 'Headers', d: 'Body', correct: 'A' },
      { q: 'Which status code indicates "Created"?', a: '200', b: '201', c: '301', d: '404', correct: 'B' },
      { q: 'Which Node module creates an HTTP server without Express?', a: 'fs', b: 'http', c: 'path', d: 'url', correct: 'B' },
      { q: 'What does app.listen() do?', a: 'Parses JSON', b: 'Starts the server on a port', c: 'Connects to a database', d: 'Logs requests', correct: 'B' },
      { q: 'Which middleware parses incoming JSON request bodies in Express?', a: 'express.json()', b: 'express.static()', c: 'express.urlencoded()', d: 'express.text()', correct: 'A' },
      { q: 'What is the purpose of next() in Express middleware?', a: 'Ends the response', b: 'Passes control to the next middleware', c: 'Restarts the server', d: 'Deletes the request', correct: 'B' },
      { q: 'Which HTTP method is typically used to update a resource fully?', a: 'GET', b: 'PUT', c: 'DELETE', d: 'OPTIONS', correct: 'B' },
    ],
    [
      { q: 'What does req.body contain in an Express route?', a: 'URL path', b: 'Parsed request payload', c: 'Response headers', d: 'Cookies only', correct: 'B' },
      { q: 'Which function signature defines Express error-handling middleware?', a: '(req,res,next)', b: '(err,req,res,next)', c: '(req,res)', d: '(err,res)', correct: 'B' },
      { q: 'What does CORS stand for?', a: 'Cross-Origin Resource Sharing', b: 'Client Origin Response System', c: 'Cross Object Request Security', d: 'Central Origin Routing Service', correct: 'A' },
      { q: 'Which npm package is commonly used to hash passwords?', a: 'bcryptjs', b: 'lodash', c: 'axios', d: 'nodemon', correct: 'A' },
      { q: 'What is JWT commonly used for?', a: 'Styling pages', b: 'Stateless authentication tokens', c: 'Database migrations', d: 'Bundling assets', correct: 'B' },
      { q: 'Which Express method defines a route for GET requests?', a: 'app.get()', b: 'app.fetch()', c: 'app.read()', d: 'app.request()', correct: 'A' },
      { q: 'What does nodemon do during development?', a: 'Minifies code', b: 'Restarts the server on file changes', c: 'Runs tests', d: 'Deploys to production', correct: 'B' },
      { q: 'Which status code generally means "Unauthorized"?', a: '400', b: '401', c: '403', d: '500', correct: 'B' },
    ],
  ],
  mongodb: [
    [
      { q: 'What is a MongoDB document stored as?', a: 'XML', b: 'BSON', c: 'CSV', d: 'YAML', correct: 'B' },
      { q: 'Which method inserts a single document into a collection?', a: 'insertOne()', b: 'addOne()', c: 'createOne()', d: 'putOne()', correct: 'A' },
      { q: 'What is the default unique identifier field in a MongoDB document?', a: 'uid', b: '_id', c: 'id', d: 'key', correct: 'B' },
      { q: 'Which operator matches documents where a field is greater than a value?', a: '$gt', b: '$more', c: '$above', d: '$over', correct: 'A' },
      { q: 'What does an index in MongoDB improve?', a: 'Write-only speed', b: 'Query performance', c: 'Disk compression', d: 'Document size', correct: 'B' },
      { q: 'Which command removes a document matching a filter?', a: 'deleteOne()', b: 'removeDoc()', c: 'dropOne()', d: 'eraseOne()', correct: 'A' },
      { q: 'What kind of database model is MongoDB?', a: 'Relational', b: 'Document-oriented NoSQL', c: 'Graph', d: 'Key-only cache', correct: 'B' },
      { q: 'Which library is commonly used to model MongoDB data in Node.js?', a: 'Sequelize', b: 'Mongoose', c: 'Knex', d: 'TypeORM', correct: 'B' },
    ],
    [
      { q: 'Which method updates multiple matching documents?', a: 'updateOne()', b: 'updateMany()', c: 'patchAll()', d: 'setMany()', correct: 'B' },
      { q: 'What does the aggregation pipeline process documents through?', a: 'A single query only', b: 'A sequence of stages', c: 'SQL joins', d: 'XML transforms', correct: 'B' },
      { q: 'Which operator checks if a field value exists in an array of options?', a: '$in', b: '$has', c: '$within', d: '$match', correct: 'A' },
      { q: 'What is a collection in MongoDB roughly equivalent to?', a: 'A row', b: 'A table in SQL', c: 'A column', d: 'A database server', correct: 'B' },
      { q: 'Which stage filters documents in an aggregation pipeline?', a: '$match', b: '$filterDoc', c: '$where', d: '$select', correct: 'A' },
      { q: 'What does replication in MongoDB provide?', a: 'Faster writes only', b: 'High availability via data copies', c: 'Smaller storage', d: 'Schema enforcement', correct: 'B' },
      { q: 'Which command lists all collections in the current database?', a: 'show collections', b: 'list tables', c: 'db.describe()', d: 'show schemas', correct: 'A' },
      { q: 'What is sharding used for?', a: 'Encrypting data', b: 'Horizontally scaling data across servers', c: 'Backing up data', d: 'Validating schemas', correct: 'B' },
    ],
  ],
};

for (const subj of subjects) {
  const sets = bank[subj.slug];
  for (let i = 0; i < sets.length; i++) {
    await upsertSet(subj.id, i + 1, sets[i], 'seed');
  }
}

// ---- Progress rows for demo student (unlock first subject, lock the rest) ----
async function upsertUser(roll, name, domainId, plainPassword, batch, email) {
  const hash = bcrypt.hashSync(plainPassword, 10);
  const existing = await db.prepare('SELECT * FROM users WHERE roll_number=?').get(roll);
  if (existing) {
    await db.prepare('UPDATE users SET name=?, password_hash=?, domain_id=?, batch=?, email=? WHERE id=?')
      .run(name, hash, domainId, batch || null, email || null, existing.id);
    return existing;
  }
  const info = await db.prepare('INSERT INTO users (roll_number, name, password_hash, domain_id, batch, email, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(roll, name, hash, domainId, batch || null, email || null, now());
  return db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
}

const demo = await upsertUser('101', 'Arjun Kumar', mern.id, 'student123', 'Dec 2026 Batch', null);
for (let i = 0; i < subjects.length; i++) {
  const s = subjects[i];
  const exists = await db.prepare('SELECT * FROM progress WHERE user_id=? AND subject_id=?').get(demo.id, s.id);
  if (!exists) {
    await db.prepare(`INSERT INTO progress (user_id, subject_id, status, practical_status) VALUES (?,?,?,?)`)
      .run(demo.id, s.id, i === 0 ? 'unlocked' : 'locked', 'locked');
  }
}

// ---- Admin accounts ----
async function upsertAdmin(username, plainPassword, role) {
  const hash = bcrypt.hashSync(plainPassword, 10);
  await db.prepare(`INSERT INTO admins (username, password_hash, role) VALUES (?,?,?)
    ON CONFLICT(username) DO UPDATE SET password_hash=excluded.password_hash, role=excluded.role`)
    .run(username, hash, role);
}
await upsertAdmin('admin', 'admin123', 'super_admin');
await upsertAdmin('editor', 'editor123', 'questions_editor');

  console.log('Seed complete.');
  console.log('Student login       -> roll: 101 / password: student123');
  console.log('Admin login (full)  -> username: admin / password: admin123');
  console.log('Admin login (editor)-> username: editor / password: editor123 (question bank only)');
}

module.exports = runSeed;

// Still runnable directly: `node src/seed.js` / `npm run seed`
if (require.main === module) {
  runSeed().catch(err => { console.error(err); process.exit(1); });
}
