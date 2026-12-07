// Nimbus REST resource: POST /v1/tech/code (Tech code). Signed-in technicians; the Nimbus technician API ACL and IntuneImagingMenu check the role.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('pinCode', request, response);
})(request, response);
