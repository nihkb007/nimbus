// Nimbus REST resource: GET /v1/tech/techcode (Tech my tech code). Signed-in technicians; the Nimbus technician API ACL and IntuneImagingMenu check the role. Never returns the code.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinMyCode', request, response);
})(request, response);
