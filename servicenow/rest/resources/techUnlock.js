// Nimbus REST resource: POST /v1/tech/claims/{code}/unlock (Tech unlock device). Signed-in technician (x_intune_imaging): the phone app's scan opens the device menu for them.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('techUnlock', request, response);
})(request, response);
