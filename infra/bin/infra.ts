#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { AlertaNinoStack } from '../lib/alertanino-stack';

const app = new cdk.App();

new AlertaNinoStack(app, 'AlertaNinoStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'us-east-2',
  },
  description: 'AlertaNiño — plataforma emergencias inundaciones Fenómeno El Niño',
});
