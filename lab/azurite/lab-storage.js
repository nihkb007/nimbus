// Lab only: creates a container in Azurite and prints a container SAS URL, standing in for the
// SAS that ServiceNow will hand the connector. Uses Azurite's well-known development account.
// Usage: node lab-storage.js <toolsDir> <container> <permissions, e.g. racwl or rl> <minutes> [blob base]
// [blob base]: another Azurite, e.g. https://127.0.0.1:10010 (the OAuth one in Test-NimbusServer.ps1).
'use strict';
const path = require('path');
const sdk = require(path.join(process.argv[2], 'node_modules', '@azure', 'storage-blob'));

const account = 'devstoreaccount1';
const key = 'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==';
const url = `${process.argv[6] || 'https://127.0.0.1:10000'}/${account}`;
const [container, permissions, minutes] = [process.argv[3], process.argv[4] || 'rl', Number(process.argv[5] || 60)];

(async () => {
  const cred = new sdk.StorageSharedKeyCredential(account, key);
  const service = new sdk.BlobServiceClient(url, cred);
  await service.getContainerClient(container).createIfNotExists();
  const sas = sdk.generateBlobSASQueryParameters({
    containerName: container,
    permissions: sdk.ContainerSASPermissions.parse(permissions),
    startsOn: new Date(Date.now() - 60000),
    expiresOn: new Date(Date.now() + minutes * 60000),
    protocol: sdk.SASProtocol.Https,
  }, cred).toString();
  process.stdout.write(`${url}/${container}?${sas}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
