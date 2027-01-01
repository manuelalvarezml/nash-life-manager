import test from 'node:test';
import assert from 'node:assert/strict';
import {captureRoutes,captureForm,noteRoute} from '../src/lib/captureRoutes.ts';
test('route-specific forms preserve the frozen destination and operation ID on retry', () => {
  const original = captureRoutes.workout;
  const draft={id:'same-operation',text:'',audio:new Blob(['synthetic'],{type:'audio/mp4'}),durationSeconds:12,route:structuredClone(original)};
  const laterDestination=captureRoutes.nutrition;
  assert.notEqual(draft.route.endpoint,laterDestination.endpoint);
  for(let i=0;i<2;i++) {
    const form=captureForm(draft.route,draft);
    assert.equal(form.get('request_id'),'same-operation');assert.equal(form.get('context'),'workout');
    assert.equal(form.get('audio').name,'note.mp4');assert.equal(form.get('duration_seconds'),'12');
  }
});
test('memory field, nutrition text and explicit question target match existing API contracts', () => {
  const draft={id:'id',text:'arroz',audio:new Blob(['voice'])};
  assert.ok(captureForm(captureRoutes.memories,draft).get('file'));
  assert.equal(captureForm(captureRoutes.nutrition,draft).get('description'),'arroz');
  const form=captureForm({...noteRoute('profile','Pregunta'),fields:{question_id:'7'}},draft);
  assert.equal(form.get('question_id'),'7');
});
