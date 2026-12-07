// Nimbus REST resource: POST /v1/job/{jobId}/device-control (Job device control). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('deviceControl', request, response);
})(request, response);
