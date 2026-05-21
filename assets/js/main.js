import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';

let scene, camera, renderer, controls;
const container = document.getElementById('canvas-container');
const loadingElement = document.getElementById('loading');

// Variables para el movimiento con teclado
const moveState = { forward: false, backward: false, left: false, right: false };
const velocity = new THREE.Vector3();
const direction = new THREE.Vector3();
let prevTime = performance.now();

// Variables para el sistema de colisiones
let raycaster;
const objectsToCollide = []; // Aquí guardaremos las paredes del aula
const playerRadius = 0.8;   // Qué tan cerca puedes estar de la pared antes de chocar

init();

function init() {
    // 1. ESCENA Y NIEBLA
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x11161b);
    scene.fog = new THREE.FogExp2(0x11161b, 0.015);

    // 2. CÁMARA (Ojos del espectador)
    camera = new THREE.PerspectiveCamera(55, container.clientWidth / container.clientHeight, 0.1, 1000);
    camera.position.set(0, 1.6, 5); // Posición inicial adentro

    // 3. RENDERIZADOR
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicMapping;
    renderer.toneMappingExposure = 1.4; 
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.xr.enabled = true; 
    container.appendChild(renderer.domElement);

    // 4. BOTÓN VR
    document.body.appendChild(VRButton.createButton(renderer));

    // 5. INICIALIZAR RAYCASTER PARA COLISIONES
    // Lanza un rayo desde la posición de la cámara apuntando hacia abajo/frente
    raycaster = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 10);

    // 6. CONTROLES EN PRIMERA PERSONA (PointerLockControls)
    controls = new PointerLockControls(camera, container);

    // Instrucción visual en pantalla
    const instructionText = document.createElement('div');
    instructionText.id = 'instructions';
    instructionText.innerHTML = '<div style="padding: 15px; background: rgba(0,0,0,0.8); border-radius: 8px; box-shadow: 0px 4px 20px rgba(0,0,0,0.5);">' +
        '<p class="mb-1 text-warning fw-bold fs-5">¡Haz clic para entrar a explorar!</p>' +
        '<small class="text-white-50">Moverse: W, A, S, D / Flechas <br> Mirar: Mover el mouse <br> Salir: Tecla ESC</small>' +
        '</div>';
    instructionText.style.position = 'absolute';
    instructionText.style.top = '50%';
    instructionText.style.left = '50%';
    instructionText.style.transform = 'translate(-50%, -50%)';
    instructionText.style.textAlign = 'center';
    instructionText.style.cursor = 'pointer';
    instructionText.style.zIndex = '10';
    container.appendChild(instructionText);

    instructionText.addEventListener('click', () => controls.lock());
    controls.addEventListener('lock', () => instructionText.style.display = 'none');
    controls.addEventListener('unlock', () => instructionText.style.display = 'block');

    // Eventos del Teclado
    const onKeyDown = (event) => {
        switch (event.code) {
            case 'ArrowUp': case 'KeyW': moveState.forward = true; break;
            case 'ArrowLeft': case 'KeyA': moveState.left = true; break;
            case 'ArrowDown': case 'KeyS': moveState.backward = true; break;
            case 'ArrowRight': case 'KeyD': moveState.right = true; break;
        }
    };

    const onKeyUp = (event) => {
        switch (event.code) {
            case 'ArrowUp': case 'KeyW': moveState.forward = false; break;
            case 'ArrowLeft': case 'KeyA': moveState.left = false; break;
            case 'ArrowDown': case 'KeyS': moveState.backward = false; break;
            case 'ArrowRight': case 'KeyD': moveState.right = false; break;
        }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    // 7. ILUMINACIÓN
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x223344, 1.0);
    hemiLight.position.set(0, 50, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(20, 40, 20);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.bias = -0.001;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x90b0ff, 0.4);
    fillLight.position.set(-20, 20, -20);
    scene.add(fillLight);

    // 8. SUELO DE ESTUDIO 
    const grid = new THREE.GridHelper(100, 100, 0xffc107, 0x2c3e50); 
    grid.position.y = -0.05; 
    grid.material.opacity = 0.2;
    grid.material.transparent = true;
    scene.add(grid);

    const floorGeo = new THREE.PlaneGeometry(1000, 1000);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x161d24, roughness: 0.4, metalness: 0.1 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.06; 
    floor.receiveShadow = true;
    scene.add(floor);

    // 9. CARGADOR DEL MODELO 3D CON REGISTRO DE COLISIONES
    const loader = new GLTFLoader();
    loader.load(
        'assets/models/Aula Y-8.glb', 
        function (gltf) {
            const model = gltf.scene;
            
            model.traverse(function (child) {
                if (child.isMesh) {
                    child.castShadow = true;
                    const meshName = child.name ? child.name.toLowerCase() : "";
                    
                    if (meshName.includes("piso") || meshName.includes("floor") || meshName.includes("ground")) {
                        child.receiveShadow = false;
                    } else {
                        child.receiveShadow = true;
                        // ¡IMPORTANTE!: Agregamos todas las mallas que NO sean el piso a la lista de colisiones (Paredes, pupitres, columnas)
                        objectsToCollide.push(child);
                    }
                    if(child.material) child.material.depthWrite = true;
                }
            });

            // Ajustar posición del modelo al centro
            const box = new THREE.Box3().setFromObject(model);
            const center = box.getCenter(new THREE.Vector3());
            model.position.x += (model.position.x - center.x);
            model.position.z += (model.position.z - center.z);
            model.position.y += (model.position.y - box.min.y); 

            scene.add(model);
            
            if(loadingElement) loadingElement.style.display = 'none';
        },
        function (xhr) { console.log((xhr.loaded / xhr.total * 100) + '% cargado'); },
        function (error) { console.error('Error:', error); }
    );

    window.addEventListener('resize', onWindowResize);
    renderer.setAnimationLoop(animate);
}

function onWindowResize() {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
}

// FUNCION MATEMÁTICA PARA DETECTAR COLISIÓN EN UNA DIRECCIÓN
function checkCollision(currentDirection) {
    // Colocamos el raycaster a la altura del pecho del jugador
    raycaster.set(camera.position, currentDirection);
    
    // Verificamos si el rayo intersecta con algún objeto de la lista (paredes)
    const intersections = raycaster.intersectObjects(objectsToCollide, true);
    
    // Si hay un objeto enfrente a menos distancia que nuestro "radio de cuerpo", hay colisión
    if (intersections.length > 0 && intersections[0].distance < playerRadius) {
        return true; 
    }
    return false;
}

function animate() {
    const time = performance.now();
    
    if (controls.isLocked === true) {
        const delta = (time - prevTime) / 1000;

        // Fricción / Amortiguación normal
        velocity.x -= velocity.x * 10.0 * delta;
        velocity.z -= velocity.z * 10.0 * delta;

        // Calcular dirección deseada basada en las teclas presionadas
        direction.z = Number(moveState.forward) - Number(moveState.backward);
        direction.x = Number(moveState.right) - Number(moveState.left);
        direction.normalize(); 

        // Modificar velocidad en base a las teclas
        if (moveState.forward || moveState.backward) velocity.z -= direction.z * 40.0 * delta;
        if (moveState.left || moveState.right) velocity.x -= direction.x * 40.0 * delta;

        // --- SISTEMA DE CONTROL DE PAREDES (COLISIONES) ---
        
        // 1. Obtener la dirección hacia donde mira la cámara en los ejes X y Z
        const lookDirection = new THREE.Vector3();
        camera.getWorldDirection(lookDirection);
        lookDirection.y = 0; // Bloqueamos el eje Y para que mirar arriba/abajo no afecte el cálculo
        lookDirection.normalize();

        // 2. Colisión al avanzar (W) o retroceder (S)
        if (velocity.z !== 0) {
            const moveDirZ = lookDirection.clone().multiplyScalar(velocity.z > 0 ? -1 : 1);
            if (checkCollision(moveDirZ)) {
                velocity.z = 0; // Frena en seco el avance si pega con pared
            }
        }

        // 3. Colisión al desplazarse a los lados (A o D)
        if (velocity.x !== 0) {
            // Calculamos el vector lateral derecho (perpendicular a la mirada)
            const rightDirection = new THREE.Vector3().crossVectors(camera.up, lookDirection).normalize();
            const moveDirX = rightDirection.clone().multiplyScalar(velocity.x > 0 ? 1 : -1);
            if (checkCollision(moveDirX)) {
                velocity.x = 0; // Frena el desplazamiento lateral si choca con pared
            }
        }

        // Aplicar los movimientos finales aprobados por el Raycaster
        controls.moveRight(-velocity.x * delta);
        controls.moveForward(-velocity.z * delta);

        // Mantener la altura del usuario siempre fija en 1.6m (evita flotar o hundirse)
        camera.position.y = 1.6;
    }

    prevTime = time;
    renderer.render(scene, camera);
}