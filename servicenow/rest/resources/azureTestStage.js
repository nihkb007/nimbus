// Nimbus REST resource: GET /v1/boot/azure-test/{nonce} (Boot Azure test stage). Device, no ServiceNow sign-in: the test's nonce is checked in IntuneImagingAzureTest.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('azureTestStage', request, response);
})(request, response);
