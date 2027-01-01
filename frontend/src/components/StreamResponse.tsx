interface StreamResponseProps {
  transcript: string;
  response: string;
  toolCalls: Array<{ name: string; args?: Record<string, unknown>; result?: string }>;
  isProcessing: boolean;
}

export function StreamResponse({ transcript, response, toolCalls, isProcessing }: StreamResponseProps) {
  if (!transcript && !response && !isProcessing) return null;

  return (
    <div className="nash-response-stack">
      {transcript && (
        <div className="nash-message-card is-personal">
          <span className="nash-message-label">Tú / ahora</span>
          <p>{transcript}</p>
        </div>
      )}

      {(response || isProcessing) && (
        <div className={`nash-message-card is-nash ${isProcessing && !response ? 'is-thinking' : ''}`}>
          <span className="nash-message-label">Nash / contigo</span>
          {response ? (
            <p className="whitespace-pre-wrap">{response}</p>
          ) : (
            <div className="nash-thinking-dots" aria-label="Nash está pensando">
              <span /><span /><span />
            </div>
          )}
        </div>
      )}

      {toolCalls.length > 0 && (
        <div className="nash-actions-note">
          <span className="nash-message-label">Conecté esto con</span>
          <div>
            {toolCalls.map((tc, i) => (
              <p key={i}>
                <span>↳</span>{' '}
                {tc.name}
                {tc.result && <small> / {tc.result}</small>}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
