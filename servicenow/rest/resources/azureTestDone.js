// Nimbus REST resource: POST /v1/boot/azure-test/{nonce}/done (Boot Azure test done). Device, no ServiceNow sign-in: the test's nonce is checked in IntuneImagingAzureTest.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('azureTestDone', request, response);
})(request, response);
