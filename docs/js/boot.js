// Before the app itself: "Try again" loads the page once more as it is, with an invitation or a place in its address. Without this file the link leads to the plain map.
document.querySelector('#boot a').addEventListener('click', (e) => { e.preventDefault(); location.reload(); });
