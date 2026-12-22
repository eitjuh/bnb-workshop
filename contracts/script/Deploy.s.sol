// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Script, console} from "forge-std/Script.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";

/// forge script script/Deploy.s.sol --rpc-url bsc_testnet --broadcast --legacy --with-gas-price 1gwei
contract Deploy is Script {
    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        console.log("Deployer:", deployer);
        console.log("Chain id:", block.chainid);

        vm.startBroadcast(pk);
        HackUSD hUSD = new HackUSD();
        ConfidentialHackUSD cHUSD = new ConfidentialHackUSD(hUSD);
        hUSD.mint(deployer, 10_000e6);
        vm.stopBroadcast();

        console.log("hUSD  (ERC-20):   ", address(hUSD));
        console.log("cHUSD (ERC-7984): ", address(cHUSD));
        console.log("Minted 10,000 hUSD to deployer");
    }
}
