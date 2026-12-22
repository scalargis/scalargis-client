const topics = {};

export function subscribe(topic, fn, override=true) {
  if (!topics[topic] || override) {
    if (topics[topic] && topics[topic] !== fn) {
      console.warn(`pubsub: a new handler took the topic "${topic}". The older component no longer gets its messages.`);
    }
    topics[topic] = fn;
  }

  return () => {
    if (topics[topic] === fn) {
      delete topics[topic];
    }
  }
}

export function publish(topic, args) {
  if (!topics[topic]) return;
  const fn = topics[topic];
  if (fn) fn(args);
}