import { strict as assert } from 'node:assert';
import { App, Stack } from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { service } from '../amplify/service';

const app = new App();
const stack = new Stack(app, 'Fixture', {env:{account:'123456789012',region:'us-east-1'}});
service(stack, {
  SS_HOST:'share.example.org', SS_VPC:'vpc-12345678', SS_AZS:'us-east-1a,us-east-1b',
  SS_SUBNETS:'subnet-12345678,subnet-87654321', SS_DB_SG:'sg-12345678',
  SS_CERT_ARN:'arn:aws:acm:us-east-1:123456789012:certificate/abcd-1234',
  SS_SECRET_ARN:'arn:aws:secretsmanager:us-east-1:123456789012:secret:example-AbCdEf',
  SS_IMAGE_DIGEST:'sha256:'+'a'.repeat(64), SS_ECR_REPO:'shubhshare',
});
const t = Template.fromStack(stack);
for (const type of ['AWS::Lambda::Function','AWS::RDS::DBInstance','AWS::Cognito::UserPool','AWS::DynamoDB::Table'])
  t.resourceCountIs(type,0);
t.resourceCountIs('AWS::ECS::Service',1);
t.hasResourceProperties('AWS::S3::Bucket',{PublicAccessBlockConfiguration:{
  BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true,
}});
t.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener',{Protocol:'HTTPS',Port:443});
t.hasResourceProperties('AWS::EC2::SecurityGroupIngress',{FromPort:5432,SourceSecurityGroupId:Match.anyValue()});
const definition = Object.values(t.findResources('AWS::ECS::TaskDefinition'))[0].Properties.ContainerDefinitions[0];
assert.equal(definition.Secrets.length,7);
assert(!definition.Environment.some((e:{Name:string}) => e.Name === 'DATABASE_URL'));
assert(JSON.stringify(definition.Image).includes('@sha256:'));
console.log('AWS stack checks passed');
