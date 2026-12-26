// The camera at the top of the page. A look changes the photo in the
// viewfinder; the shutter blinks and moves on to the next photo. All the
// pictures were made by Sage itself.
(function () {
  var camera = document.querySelector('.camera');
  if (!camera) return;
  var finder = camera.querySelector('.finder');
  var photo = finder.querySelector('img');
  var name = camera.querySelector('.camera__look');
  var note = camera.querySelector('.camera__note');
  var looks = Array.prototype.slice.call(camera.querySelectorAll('.strip button'));
  var scenes = [
    ['lake', 'A turquoise mountain lake'],
    ['tree', 'An orange maple in a park in fall'],
    ['bridge', 'A red suspension bridge over the sea'],
    ['valley', 'A lake in a valley of pines']
  ];
  var scene = 0, look = 'cinema';

  function file(s, l) { return '/assets/img/sage/' + scenes[s][0] + '-' + l + '.webp'; }

  function show() {
    var on = looks.filter(function (b) { return b.dataset.look === look; })[0];
    photo.src = file(scene, look);
    photo.alt = scenes[scene][1] + ', in the ' + on.dataset.name + ' look';
    name.textContent = on.dataset.name;
    note.textContent = on.dataset.note;
    looks.forEach(function (b) {
      b.setAttribute('aria-pressed', String(b === on));
      b.querySelector('img').src = file(scene, b.dataset.look + '-tile');
    });
  }

  // The rest of this photo's looks, and the next photo, so a tap is instant.
  function ready() {
    looks.forEach(function (b) { new Image().src = file(scene, b.dataset.look); });
    new Image().src = file((scene + 1) % scenes.length, look);
  }

  looks.forEach(function (b) {
    b.addEventListener('click', function () { look = b.dataset.look; show(); });
  });
  camera.querySelector('.shutter').addEventListener('click', function () {
    scene = (scene + 1) % scenes.length;
    finder.classList.remove('blink');
    void finder.offsetWidth;
    finder.classList.add('blink');
    show();
    ready();
  });
  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready);
})();
