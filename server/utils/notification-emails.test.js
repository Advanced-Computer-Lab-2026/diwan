import test from 'node:test';
import assert from 'node:assert/strict';
import { emailText } from './notification-emails.js';

test('emails greet the person and say where to open the notification', () => {
  assert.equal(
    emailText({ fullName: 'Sara Ali', message: 'Your schedule was processed.', url: 'http://127.0.0.1:5173/schedule' }),
    'Hello Sara Ali,\n\nYour schedule was processed.\n\nOpen it in Diwan: http://127.0.0.1:5173/schedule',
  );
  assert.equal(emailText({ fullName: 'Sara Ali', message: 'Done.', url: null }), 'Hello Sara Ali,\n\nDone.\n\nLog in to Diwan to see the details.');
});
