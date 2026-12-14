// One function serves every path that is not a file in public/. See vercel.json.
import { handle } from '../lib/war.js';

const run = (request) => handle(request, process.env);
export { run as GET, run as HEAD, run as POST, run as PUT, run as PATCH, run as DELETE, run as OPTIONS };
