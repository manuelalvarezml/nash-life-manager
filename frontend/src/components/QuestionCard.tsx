import { useState } from 'react';
import { useCaptureTarget } from '../hooks/captureContext';
import { answerQuestion, type Question } from '../api';

interface QuestionCardProps {
  question: Question;
  onAnswered: (questionId: number) => void;
}

// User-friendly labels for question types
const TYPE_LABELS: Record<string, string> = {
  scaling: '1-10',
  this_or_that: 'Esto o aquello',
  last_instance: 'Ultima vez',
  quick_fact: 'Dato rapido',
  single_most: 'Lo mas importante',
  tomorrow_change: 'Cambio mañana',
  // Legacy types (in case old questions exist)
  memory_archaeology: 'Memoria',
  exception: 'Excepcion',
  parts_work: 'Partes',
  behavioral_chain: 'Cadena',
  future_self: 'Futuro',
  contrast: 'Contraste',
};

export function QuestionCard({ question, onAnswered }: QuestionCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useCaptureTarget({context: 'profile', label: 'Respuesta a pregunta', endpoint: '/api/questions/answer', fields: {question_id: String(question.id)}}, (response: Awaited<ReturnType<typeof answerQuestion>>) => { setResult('Respondida.'); setSelected(false); if (response.ok) onAnswered(question.id); }, selected);

  const isAnswered = question.was_answered === 1;

  return (
    <article className={`nash-question-card ${isAnswered ? 'is-answered' : ''}`}>
      <span className="nash-question-type">
        {TYPE_LABELS[question.question_type] || question.question_type}
      </span>
      <p className="nash-question-copy">{question.question_text}</p>

      <div className="nash-question-actions">
        <button
          onClick={() => setExpanded(!expanded)}
          className="nash-question-why"
        >
          {expanded ? 'Ocultar motivo' : '¿Por qué esta pregunta?'}
        </button>

        {!isAnswered && <button onClick={() => setSelected(!selected)} aria-pressed={selected}>{selected ? 'Pregunta seleccionada' : 'Responder'}</button>}

        {isAnswered && (
          <span className="nash-question-done">✓ Respondida</span>
        )}
      </div>

      {expanded && question.why_asked && (
        <p className="nash-question-reason">
          {question.why_asked}
        </p>
      )}

      {result && (
        <p className={`nash-question-result ${result.startsWith('Error') ? 'is-error' : ''}`}>
          {result}
        </p>
      )}

    </article>
  );
}
