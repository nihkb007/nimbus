# Company BitLocker (run-script step)

`Enable-CompanyBitLocker.ps1` turns BitLocker on at first boot the way the SCCM image's Enable BitLocker step does: TPM protector,
used space only, XTS-AES 128, and a recovery password stored in Active Directory (domain joined devices) or Microsoft Entra ID
(Entra joined devices).

- Upload it in the Content Library (Scripts and files) and add a **run-script** step with `params.script = { "content": "<id>" }`,
  at first boot after the joins and before the ready check. Optional `params.arguments`: `-Escrow ad|entra` (default auto).
- When the recovery password cannot be stored yet (a laptop imaged away from the office has no domain controller in reach), the drive
  still encrypts, but its protection stays suspended so nobody can be locked out without a stored key. The SYSTEM task
  "Nimbus BitLocker key backup" tries again at every start and every hour, turns protection on once the key is stored, and removes itself.
- Its log is `C:\ProgramData\Nimbus\BitLocker\bitlocker.log` (uploaded with the job's first boot logs). Output lines
  `NIMBUS-SET BitLockerState=on | waiting-for-key-backup | no-tpm | no-escrow` reach later steps.

- **v2 (2026-11-05):** the recovery password protector is added before encryption starts (the company Group Policy refuses to encrypt
  without one: 0x8031002C on IMG0001195), a TPM protector left by an earlier try that did not start encryption is taken off first, and the
  BitLocker cmdlets never write warnings or information (Enable-BitLocker printed the new recovery password in a warning, which reached the
  job's log). Engine 0.13.88 also masks anything shaped like a recovery password in every log it uploads.
