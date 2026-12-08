// What the view's parts (the other files in src/view/) read from the view's thread, src/draw-worker.js. That file
// fills V with getters on its own live values (search it for "Object.defineProperties(V"), so V.mode here is always the
// mode there. A part that needs a value it does not have yet adds one line to that list. A few have setters too: those
// values are set both there and in a part.
export const V = {};
