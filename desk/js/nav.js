// Navigation between screens: main.js installs the handler; screens and the desktop menu call go().
let handler = () => {};
export const go = (name, params) => handler(name, params || {});
export const setHandler = f => { handler = f; };
