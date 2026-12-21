import { defineBackend } from '@aws-amplify/backend';
import { service } from './service';

const backend = defineBackend({});
service(backend.createStack('ShubhShare'), process.env);
