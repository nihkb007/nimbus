// Nimbus REST resource: GET /v1/job/{jobId}/driverpack (Job driver pack). Device, no ServiceNow sign-in: the contract's tokens are checked in IntuneImagingProcessor.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('driverpack', request, response);
})(request, response);
