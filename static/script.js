// ============================================================================
// ИНИЦИАЛИЗАЦИЯ ПЕРЕМЕННЫХ
// ============================================================================

// Хранилище цветов для каждого уникального класса объектов (чтобы один класс всегда был одного цвета)
var bounding_box_colors = {};

// Порог уверенности модели, ниже которого предсказания игнорируются (по умолчанию 0.6 = 60%)
var user_confidence = 0.6;

// Список возможных цветов для bounding boxes. 
// Цвета назначаются случайно, но после использования удаляются из этого массива.
var color_choices = [
  "#C7FC00", // ярко-зеленый
  "#FF00FF", // фуксия
  "#8622FF", // фиолетовый
  "#FE0056", // красный
  "#00FFCE", // бирюзовый
  "#FF8000", // оранжевый
  "#00B7EB", // голубой
  "#FFFF00", // желтый
  "#0E7AFE", // синий
  "#FFABAB", // светло-розовый
  "#0000FF", // классический синий
  "#CCCCCC", // серый
];

// Флаг, указывающий, был ли canvas уже инициализирован (наложение на видео)
var canvas_painted = false;

// Получаем DOM-элемент canvas и его 2D контекст для рисования
var canvas = document.getElementById("video_canvas");
var ctx = canvas.getContext("2d");

// Создаем экземпляр движка инференса от Inference.js (библиотека для запуска моделей)
const inferEngine = new inferencejs.InferenceEngine();

// ID воркера модели (будет получен после загрузки модели)
var modelWorkerId = null;


// ============================================================================
// ОСНОВНАЯ ФУНКЦИЯ: ОБРАБОТКА КАДРОВ И ИНФЕРЕНС МОДЕЛИ
// ============================================================================

/**
 * detectFrame() - рекурсивная функция (через requestAnimationFrame),
 * которая на каждом кадре вызывает модель, рисует bounding boxes и 
 * планирует следующий вызов.
 */
function detectFrame() {
  // Если модель еще не загружена (нет modelWorkerId), просто ждем следующий кадр
  if (!modelWorkerId) return requestAnimationFrame(detectFrame);

  // Запускаем инференс на текущем кадре видео
  inferEngine.infer(modelWorkerId, new inferencejs.CVImage(video)).then(function(predictions) {

    // ========== ПЕРВЫЙ ЗАПУСК: ИНИЦИАЛИЗАЦИЯ CANVAS И ПОЗИЦИОНИРОВАНИЕ ==========
    if (!canvas_painted) {
      var video_start = document.getElementById("video1");

      // Подгоняем canvas под позицию видео (абсолютное позиционирование)
      canvas.top = video_start.top;
      canvas.left = video_start.left;
      canvas.style.top = video_start.top + "px";
      canvas.style.left = video_start.left + "px";
      canvas.style.position = "absolute";

      video_start.style.display = "block";   // показываем видео
      canvas.style.display = "absolute";     // TODO: здесь ошибка — вероятно, нужно "block"? 
      canvas_painted = true;                 // флаг инициализации

      // Прячем индикатор загрузки
      var loading = document.getElementById("loading");
      loading.style.display = "none";
    }

    // Планируем обработку следующего кадра (после отрисовки текущего)
    requestAnimationFrame(detectFrame);

    // Очищаем canvas от предыдущих bounding boxes
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Если видео существует — рисуем новые bounding boxes на основе предсказаний
    if (video) {
      drawBoundingBoxes(predictions, ctx);
    }
  });
}

// ============================================================================
// ОТРИСОВКА BOUNDING BOXES И ТЕКСТА
// ============================================================================

/**
 * drawBoundingBoxes(predictions, ctx)
 * Принимает массив предсказаний модели и контекст canvas'а.
 * Рисует рамки, текст с классом и процентом уверенности.
 */
function drawBoundingBoxes(predictions, ctx) {
  // Для каждого предсказания (объекта, найденного моделью)
  for (var i = 0; i < predictions.length; i++) {
    var confidence = predictions[i].confidence;

    console.log(user_confidence);   // отладка: выводим порог уверенности в консоль

    // Если уверенность модели ниже заданного порога — пропускаем предсказание
    if (confidence < user_confidence) {
      continue;
    }

    // Назначаем цвет: если класс уже встречался, берем из кэша (bounding_box_colors)
    if (predictions[i].class in bounding_box_colors) {
      ctx.strokeStyle = bounding_box_colors[predictions[i].class];
    } else {
      // Если класс новый — берем случайный цвет из color_choices
      var color = color_choices[Math.floor(Math.random() * color_choices.length)];
      ctx.strokeStyle = color;

      // Удаляем использованный цвет из массива (чтобы не повторялся)
      color_choices.splice(color_choices.indexOf(color), 1);

      // Сохраняем цвет для этого класса на будущее
      bounding_box_colors[predictions[i].class] = color;
    }

    var prediction = predictions[i];

    // Bounding box в формате: центр (x, y), ширина, высота
    // Пересчитываем координаты верхнего левого угла для рисования
    var x = prediction.bbox.x - prediction.bbox.width / 2;
    var y = prediction.bbox.y - prediction.bbox.height / 2;
    var width = prediction.bbox.width;
    var height = prediction.bbox.height;

    // Рисуем прямоугольник (рамку)
    ctx.rect(x, y, width, height);
    ctx.fillStyle = "rgba(0, 0, 0, 0)";  // прозрачная заливка
    ctx.fill();

    ctx.fillStyle = ctx.strokeStyle;      // цвет текста = цвет рамки
    ctx.lineWidth = "4";                 // толщина линии рамки
    ctx.strokeRect(x, y, width, height); // отрисовка рамки

    ctx.font = "25px Arial";             // шрифт для текста
    // Текст с именем класса и процентом уверенности (над рамкой)
    ctx.fillText(prediction.class + " " + Math.round(confidence * 100) + "%", x, y - 10);
  }
}

// ============================================================================
// ИНИЦИАЛИЗАЦИЯ: ЗАПРОС ВЕБ-КАМЕРЫ И ЗАГРУЗКА МОДЕЛИ
// ============================================================================

/**
 * webcamInference()
 * Запрашивает доступ к веб-камере, создает элемент video,
 * загружает модель Roboflow и запускает detectFrame().
 */
function webcamInference() {
  // Показываем индикатор загрузки
  var loading = document.getElementById("loading");
  loading.style.display = "block";

  // Запрашиваем доступ к камере (facingMode: "environment" — задняя камера)
  navigator.mediaDevices
    .getUserMedia({ video: { facingMode: "environment" } })
    .then(function(stream) {
      // Создаем элемент video
      video = document.createElement("video");
      video.srcObject = stream;
      video.id = "video1";

      // Прячем видео до момента готовности
      video.style.display = "none";
      video.setAttribute("playsinline", "");  // важно для iOS

      // Вставляем video после canvas
      document.getElementById("video_canvas").after(video);

      // Когда метаданные (размеры) загружены — начинаем проигрывание
      video.onloadedmetadata = function() {
        video.play();
      }

      // Когда видео начало проигрываться — настраиваем размеры
      video.onplay = function() {
        height = video.videoHeight;
        width = video.videoWidth;

        // Фиксируем размеры на 640x480 (масштабирование)
        video.width = width;
        video.height = height;
        video.style.width = 640 + "px";
        video.style.height = 480 + "px";

        canvas.style.width = 640 + "px";
        canvas.style.height = 480 + "px";
        canvas.width = width;
        canvas.height = height;

        // Показываем canvas
        document.getElementById("video_canvas").style.display = "block";
      };

      ctx.scale(1, 1);   // Сброс масштаба контекста

      // Загружаем модель Roboflow: 
      // MODEL_NAME, MODEL_VERSION, publishable_key и CONFIDENCE_THRESHOLD — 
      // глобальные переменные (вероятно, определены в index.html)
      inferEngine.startWorker(MODEL_NAME, MODEL_VERSION, publishable_key, [{ scoreThreshold: CONFIDENCE_THRESHOLD }])
        .then((id) => {
          modelWorkerId = id;          // сохраняем ID воркера
          detectFrame();               // запускаем цикл обработки кадров
        });
    })
    .catch(function(err) {
      console.log(err);   // ошибка доступа к камере
    });
}

// ============================================================================
// ОБРАБОТЧИК ПОРОГА УВЕРЕННОСТИ (UI SLIDER)
// ============================================================================

/**
 * changeConfidence()
 * Срабатывает при изменении ползунка confidence (от 0 до 100),
 * пересчитывает user_confidence в дробное значение (0.0–1.0).
 */
function changeConfidence () {
  user_confidence = document.getElementById("confidence").value / 100;
}

// Навешиваем обработчик на input-элемент с id="confidence"
document.getElementById("confidence").addEventListener("input", changeConfidence);

// ЗАПУСК ВСЕГО ПРИЛОЖЕНИЯ
webcamInference();