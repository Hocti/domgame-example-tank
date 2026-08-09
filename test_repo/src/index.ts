// A package that belongs to *this game*, not to the framework.
//
// It exists to prove the shape works: `games/tanks/` is one private git repo holding several
// pnpm packages, and the game imports its siblings by package name (`tanks-test-repo`) exactly
// the way it imports a framework library. Nothing in libs/ or packages/ knows this file exists,
// and nothing in the public repo records that it does.
//
// Code that is only ever going to be used by this game goes here — or in a sibling next to it.
// Code that a *second* game would want goes in the framework's libs/ or packages/ instead.

/** The string the game renders, so it is obvious the cross-package import resolved. */
export const HELLO = 'hello world';
