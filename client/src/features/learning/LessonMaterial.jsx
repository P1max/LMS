import React from 'react';

export default function LessonMaterial({ blocks }) {
  return blocks.map((block, index) => {
    if (block.kind === 'code') return <pre key={index}><code>{block.text}</code></pre>;
    if (block.kind === 'practice') return <aside className="lesson-practice" key={index}><h3>Попробуйте сами</h3><p>{block.text}</p></aside>;
    return <p className="lesson-text" key={index}>{block.text}</p>;
  });
}
