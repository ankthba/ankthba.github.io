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
  // Each photo comes up in the look it was picked for.
  var scenes = [
    ['pines', 'A mountain lake seen past pine branches', 'cinema'],
    ['greenhouse', 'Plants and tables in a sunny greenhouse', 'everyday'],
    ['island', 'A mountain behind a small island in a lake', 'summer'],
    ['church', 'A white church with a red roof, above the sea', 'chrome'],
    ['dunes', 'Grass on black sand, with mountains behind it', 'mono'],
    ['fog', 'A glacier under low fog', 'dream']
  ];
  var scene = 0, look = scenes[0][2];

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
    var next = (scene + 1) % scenes.length;
    new Image().src = file(next, scenes[next][2]);
  }

  looks.forEach(function (b) {
    b.addEventListener('click', function () { look = b.dataset.look; show(); });
  });
  camera.querySelector('.shutter').addEventListener('click', function () {
    scene = (scene + 1) % scenes.length;
    look = scenes[scene][2];
    finder.classList.remove('blink');
    void finder.offsetWidth;
    finder.classList.add('blink');
    show();
    ready();
  });
  if (document.readyState === 'complete') ready();
  else window.addEventListener('load', ready);
})();
