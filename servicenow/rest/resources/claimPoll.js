// Nimbus REST resource: GET /v1/boot/claim/{code} (Boot claim poll). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('claimPoll', request, response);
})(request, response);
