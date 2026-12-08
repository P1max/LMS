module.exports = [
  {
    key: 'web-http', title: 'Запрос и ответ HTTP', blocks: [
      { kind: 'text', text: 'Браузер отправляет запрос, а сервер отвечает. Метод GET запрашивает представление ресурса. Когда приложение открывает каталог, оно отправляет GET /api/courses и получает список курсов в формате JSON.' },
      { kind: 'code', text: 'const response = await fetch("/api/courses");\nif (!response.ok) throw new Error(`HTTP ${response.status}`);\nconst { data } = await response.json();' },
      { kind: 'practice', text: 'Открой вкладку Network в DevTools, обнови каталог и найди запрос courses. Посмотри метод, код ответа и тело JSON. Объясни, что означает код 200.' },
    ],
  },
  {
    key: 'web-react', title: 'Состояние компонента React', blocks: [
      { kind: 'text', text: 'Состояние хранит данные между рендерами. Вызов функции обновления просит React выполнить новый рендер, а текущий обработчик продолжает видеть значение из своего рендера.' },
      { kind: 'code', text: 'const [count, setCount] = useState(0);\n<button onClick={() => setCount((previous) => previous + 1)}>\n  {count}\n</button>' },
      { kind: 'practice', text: 'Собери счётчик с кнопкой сброса. Проследи, где изменяется состояние и где новое значение появляется в разметке.' },
    ],
  },
  {
    key: 'web-events', title: 'Обсуждения в реальном времени', blocks: [
      { kind: 'text', text: 'Socket.IO передаёт именованные события по соединению между браузером и сервером. Комната объединяет сокеты участников одного обсуждения. Сервер выбирает комнату, а клиент регистрирует обработчик события.' },
      { kind: 'code', text: 'io.to(room).emit("chat:message", message);\n// В браузере:\nsocket.on("chat:message", onMessage);' },
      { kind: 'practice', text: 'Открой обсуждение в двух окнах и отправь сообщение из первого. Объясни, какой обработчик вызван в каждом окне и почему обновлять страницу не нужно.' },
    ],
  },
];
