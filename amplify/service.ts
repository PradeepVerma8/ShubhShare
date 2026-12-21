import { CfnOutput, Duration, RemovalPolicy, Stack } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as alb from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';

export function service(stack: Stack, env: Record<string, string | undefined>) {
  const required = (name: string, pattern: RegExp) => {
    const value = env[name] ?? '';
    if (!pattern.test(value)) throw new Error('Missing or invalid ' + name);
    return value;
  };
  const host = required('SS_HOST', /^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/);
  const origin = 'https://' + host;
  const vpc = ec2.Vpc.fromVpcAttributes(stack, 'Network', {
    vpcId: required('SS_VPC', /^vpc-[a-f0-9]+$/),
    availabilityZones: required('SS_AZS', /^[a-z0-9-]+,[a-z0-9-]+$/).split(','),
    publicSubnetIds: required('SS_SUBNETS', /^subnet-[0-9a-f]+,subnet-[0-9a-f]+$/).split(','),
  });
  const edge = new ec2.SecurityGroup(stack, 'Edge', { vpc, allowAllOutbound: false });
  const runtime = new ec2.SecurityGroup(stack, 'Runtime', { vpc, allowAllOutbound: false });
  const db = ec2.SecurityGroup.fromSecurityGroupId(stack, 'Database',
    required('SS_DB_SG', /^sg-[a-f0-9]+$/));
  runtime.connections.allowFrom(edge, ec2.Port.tcp(8080));
  runtime.connections.allowTo(db, ec2.Port.tcp(5432));
  runtime.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443));
  const bucket = new s3.Bucket(stack, 'Ciphertext', {
    blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true,
    encryption: s3.BucketEncryption.S3_MANAGED, removalPolicy: RemovalPolicy.RETAIN,
    objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
  });
  const task = new ecs.FargateTaskDefinition(stack, 'WebTask', {
    cpu: 512, memoryLimitMiB: 2048, ephemeralStorageGiB: 40,
    runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX },
  });
  task.addToTaskRolePolicy(new iam.PolicyStatement({
    actions: ['s3:GetObject','s3:PutObject','s3:DeleteObject'], resources: [bucket.arnForObjects('sealed/*')],
  }));
  task.addToTaskRolePolicy(new iam.PolicyStatement({
    actions: ['s3:ListBucket'], resources: [bucket.bucketArn],
    conditions: { StringEquals: { 's3:prefix': 'sealed/' } },
  }));
  const secret = Secret.fromSecretCompleteArn(stack, 'Settings',
    required('SS_SECRET_ARN', /^arn:aws:secretsmanager:[a-z0-9-]+:\d{12}:secret:[\w/+=.@-]+-[A-Za-z0-9]{6}$/));
  const names = ['DATABASE_URL','FLASK_SECRET_KEY','SUPPORT_SECRET_KEY','QUICKEVENT_ADMIN_PASSWORD',
    'GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','QUICKEVENT_TOKEN_ENCRYPTION_KEY'];
  const repo = ecr.Repository.fromRepositoryName(stack, 'Images', required('SS_ECR_REPO', /^[a-z0-9][a-z0-9._/-]*$/));
  const settings: Record<string, string> = {
    APP_ENV: 'production', FLASK_DEBUG: '0', SHUBH_HTTPS_ONLY: '1', QUICKSHARE_TUNNEL_HOST: '',
    QUICKSHARE_PUBLIC_URL: origin, QUICKEVENT_PUBLIC_URL: origin, SITE_BASE_URL: origin,
    PUBLIC_BASE_URL: origin, GOOGLE_PUBLIC_REDIRECT_URI: origin + '/quickevent/google/callback',
    QUICKEVENT_STORAGE_PROVIDER: 'google_drive', QUICKEVENT_STORAGE_MODE: 'cloud_only',
    QUICKEVENT_STORAGE_DIR: '/tmp/events', SHUBH_TRANSFER_DIR: '/tmp/uploads',
    SHUBH_TRANSFER_BACKEND: 'postgres', SHUBH_SUPPORT_BACKEND: 'postgres',
    SHUBH_TRANSFER_BUCKET: bucket.bucketName, PGSSLROOTCERT: '/etc/rds.pem',
  };
  for (const key of ['SITE_OPERATOR','CONTACT_EMAIL','SUPPORT_EMAIL','REPORT_EMAIL','POLICY_EFFECTIVE_DATE',
    'REPORT_REVIEW_PROCESS','DELETION_PROCESS','SERVICE_PROVIDERS','RETENTION_DETAILS',
    'PRICING_DETAILS','FACE_PERMISSION_PROCESS','POLICIES_REVIEWED','SEO_INDEXING_ENABLED',
    'GUIDE_PUBLICATION_DATES','GOOGLE_SITE_VERIFICATION','BING_SITE_VERIFICATION',
    'SHUBH_TRANSFER_LIMIT_MB','SHUBH_TRANSFER_MINUTES','SHUBH_TRANSFER_STORAGE_MB',
    'QUICKSHARE_GITHUB_URL','QUICKSHARE_LINKEDIN_URL','QUICKSHARE_INSTAGRAM_URL',
    'GA4_MEASUREMENT_ID','CERTIFIED_CMP_VERIFIED','ADSENSE_PUBLISHER_ID','ADSENSE_CLIENT_ID',
    'ADSENSE_AUTO_ADS_ENABLED','ADSENSE_VERIFICATION_ENABLED','ADSENSE_ADS_TXT_ENABLED',
    'ADSENSE_ENABLED','ADSENSE_ADS_TXT_RECORD','ADSENSE_SITE_READY','ADSENSE_MANUAL_ENABLED',
    'ADSENSE_TRANSFER_GUIDE_SLOT','ADSENSE_COMPRESSION_GUIDE_SLOT']) {
    if (env[key]) settings[key] = env[key]!;
  }
  if (env.MAIL_ENABLED === '1') {
    settings.MAIL_ENABLED = '1';
    settings.SMTP_HOST = required('SMTP_HOST', /^[a-zA-Z0-9.-]+$/);
    settings.SMTP_PORT = required('SMTP_PORT', /^(465|587)$/);
    names.push('SMTP_USERNAME','SMTP_PASSWORD');
    runtime.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(Number(settings.SMTP_PORT)));
  }
  task.addContainer('Flask', {
    image: ecs.ContainerImage.fromEcrRepository(repo, required('SS_IMAGE_DIGEST', /^sha256:[0-9a-f]{64}$/)),
    environment: settings, portMappings: [{containerPort: 8080}],
    secrets: Object.fromEntries(names.map(k => [k, ecs.Secret.fromSecretsManager(secret,k)])),
    logging: ecs.LogDrivers.awsLogs({streamPrefix:'web', logGroup:new logs.LogGroup(stack,'Logs',
      {retention:logs.RetentionDays.TWO_WEEKS, removalPolicy:RemovalPolicy.RETAIN})}),
  });
  const cluster = new ecs.Cluster(stack, 'Cluster', {vpc});
  const web = new ecs.FargateService(stack, 'Web', {
    cluster, taskDefinition: task, desiredCount: 1, securityGroups:[runtime],
    vpcSubnets:{subnetType:ec2.SubnetType.PUBLIC}, assignPublicIp:true,
    circuitBreaker: {rollback:true}, healthCheckGracePeriod:Duration.minutes(2),
  });
  const lb = new alb.ApplicationLoadBalancer(stack,'Alb',{
    vpc, internetFacing:true, securityGroup:edge, idleTimeout:Duration.seconds(900),
    dropInvalidHeaderFields:true,
  });
  const https = lb.addListener('Https',{port:443, protocol:alb.ApplicationProtocol.HTTPS,
    sslPolicy:alb.SslPolicy.TLS13_RES,
    certificates:[alb.ListenerCertificate.fromArn(required('SS_CERT_ARN', /^arn:aws:acm:[a-z0-9-]+:\d{12}:certificate\/[a-f0-9-]+$/))],
    defaultAction:alb.ListenerAction.fixedResponse(404)});
  https.addTargets('App',{priority:1, conditions:[alb.ListenerCondition.hostHeaders([host])],
    port:8080, protocol:alb.ApplicationProtocol.HTTP, targets:[web],
    healthCheck:{path:'/healthz',healthyHttpCodes:'200'},deregistrationDelay:Duration.seconds(120)});
  new CfnOutput(stack,'AliasTarget',{value:lb.loadBalancerDnsName});
}
