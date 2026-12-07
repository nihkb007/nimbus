// Nimbus REST resource: POST /v1/tech/assignments (Tech assign serial). Signed-in technician (x_intune_imaging).
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techAssign', request, response);
})(request, response);
