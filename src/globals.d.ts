/** Set in vite.config.mts: true outside Vercel production, where the design lab route is built in. */
declare const __DESIGN_LAB__: boolean;
/** True in the behaviour tests, which run without the glass (see tests/e2e/fixtures.ts). */
interface Window { __noGlass?: boolean }
